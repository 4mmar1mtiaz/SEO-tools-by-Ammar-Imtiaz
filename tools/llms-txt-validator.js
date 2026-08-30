#!/usr/bin/env node

// =============================================================================
// Author: Ammar Imtiaz
// Links:
//   www.ammarimtiaz.com
//   linkedin.com/in/ammarimtiaz
//   github.com/4mmar1mtiaz
// =============================================================================

// =============================================================================
// CONSTANTS
// =============================================================================

const PITCH = 'Validates llms.txt files for structure, links, and accessibility.';

const USAGE = [
  ['<file>', 'Read a local llms.txt file'],
  ['<url>', 'Fetch /llms.txt from a domain'],
  ['-', 'Read llms.txt from stdin'],
  ['--demo', 'Run with demo data (no API key needed)'],
  ['--help', 'Show this help message'],
];

const STATUS = {
  PASS: { glyph: '+', color: 'green', label: 'PASS' },
  WARN: { glyph: '?', color: 'amber', label: 'WARN' },
  FAIL_CHECK: { glyph: '-', color: 'red', label: 'FAIL' },
  DEAD: { glyph: 'x', color: 'red', label: 'DEAD' },
  SCORE: { glyph: '*', color: 'teal', label: 'SCORE' },
  FAIL: { glyph: '!', color: 'red', label: 'FAIL' },
};

const ITEM_NOUN = 'check';
const NOTE_LABEL = 'Fix';
const NO_SEARCH_NOTE =
  'Note: This tool does not search the web. It only validates the file itself.';
const SUMMARY_NOTE = (items) => {
  const scores = items.filter((i) => i.status === 'SCORE');
  if (scores.length > 0) {
    return `Overall score: ${scores[0].was}`;
  }
  return '';
};

// =============================================================================
// HELPER: ANSI Colors
// =============================================================================

const C = {
  green: (s) => `\x1b[32m${s}\x1b[0m`,
  amber: (s) => `\x1b[33m${s}\x1b[0m`,
  red: (s) => `\x1b[31m${s}\x1b[0m`,
  teal: (s) => `\x1b[36m${s}\x1b[0m`,
  dim: (s) => `\x1b[2m${s}\x1b[0m`,
  text: (s) => s,
};

// =============================================================================
// HELPER: Output Functions
// =============================================================================

let lastLineLength = 0;
let progressActive = false;

function line(text) {
  const clean = text.replace(/\x1b\[[0-9;]*m/g, '');
  const len = clean.length;
  const padding = lastLineLength > len ? ' '.repeat(lastLineLength - len) : '';
  process.stdout.write(`\r${text}${padding}`);
  lastLineLength = len;
  progressActive = true;
}

function endline() {
  if (progressActive) {
    process.stdout.write('\n');
    progressActive = false;
  }
  lastLineLength = 0;
}

function out(text) {
  endline();
  console.log(text);
}

// =============================================================================
// HELPER: Text Utilities
// =============================================================================

function bold(text) {
  return `\x1b[1m${text}\x1b[0m`;
}

function bar(i, total) {
  const width = 20;
  const filled = Math.round((i / total) * width);
  const empty = width - filled;
  return `[${'#'.repeat(filled)}${'-'.repeat(empty)}]`;
}

function wrap(text, width) {
  const words = text.split(' ');
  const lines = [];
  let current = '';
  for (const word of words) {
    if (current.length + word.length + 1 > width) {
      lines.push(current);
      current = word;
    } else {
      current = current ? `${current} ${word}` : word;
    }
  }
  if (current) lines.push(current);
  return lines.join('\n');
}

function clip(text, n) {
  if (text.length <= n) return text;
  return text.slice(0, n - 3) + '...';
}

function pad(text, n) {
  const str = String(text);
  return str.length >= n ? str : str + ' '.repeat(n - str.length);
}

// =============================================================================
// HELPER: parseJSON
// =============================================================================

function parseJSON(text) {
  // Try direct parse
  try {
    return JSON.parse(text);
  } catch (e) {
    // try fenced block
  }

  // Try fenced code block
  const match = text.match(/```(?:json)?\s*\n?([\s\S]*?)\n?```/);
  if (match) {
    try {
      return JSON.parse(match[1].trim());
    } catch (e) {
      // try brace scan
    }
  }

  // Try brace scan
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start !== -1 && end > start) {
    try {
      return JSON.parse(text.slice(start, end + 1));
    } catch (e) {
      // nothing works
    }
  }

  throw new Error('Cannot parse JSON from text');
}

// =============================================================================
// HELPER: mapLimit
// =============================================================================

async function mapLimit(items, limit, fn) {
  const results = [];
  const executing = [];
  let index = 0;

  for (const item of items) {
    const p = Promise.resolve().then(() => fn(item, index));
    const e = p.then(() => {
      executing.splice(executing.indexOf(e), 1);
    });
    results.push(p);
    executing.push(e);
    index++;

    if (executing.length >= limit) {
      await Promise.race(executing);
    }
  }

  return Promise.all(results);
}

// =============================================================================
// HELPER: ask (API call)
// =============================================================================

async function ask(P, { system, prompt, schema, search, maxTokens }) {
  const apiKey =
    process.env.ANTHROPIC_API_KEY ||
    process.env.OPENAI_API_KEY ||
    process.env.GEMINI_API_KEY;

  if (!apiKey) {
    throw new Error(
      'No API key found. Set ANTHROPIC_API_KEY, OPENAI_API_KEY, or GEMINI_API_KEY.'
    );
  }

  let provider, url, headers, body;

  if (process.env.ANTHROPIC_API_KEY) {
    provider = 'Anthropic';
    url = 'https://api.anthropic.com/v1/messages';
    headers = {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    };
    body = {
      model: 'claude-sonnet-4-20250514',
      max_tokens: maxTokens || 1000,
      messages: [
        { role: 'user', content: `${system ? system + '\n' : ''}${prompt}` },
      ],
    };
  } else if (process.env.OPENAI_API_KEY) {
    provider = 'OpenAI';
    url = 'https://api.openai.com/v1/chat/completions';
    headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    };
    body = {
      model: 'gpt-4o',
      max_tokens: maxTokens || 1000,
      messages: [
        ...(system ? [{ role: 'system', content: system }] : []),
        { role: 'user', content: prompt },
      ],
    };
  } else {
    provider = 'Gemini';
    url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-pro:generateContent?key=${apiKey}`;
    headers = { 'Content-Type': 'application/json' };
    body = {
      contents: [
        {
          parts: [
            { text: `${system ? system + '\n' : ''}${prompt}` },
          ],
        },
      ],
    };
  }

  line(`  Calling ${provider}...`);
  const response = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`API error ${response.status}: ${errText.slice(0, 500)}`);
  }

  const data = await response.json();

  if (provider === 'Anthropic') {
    return data.content[0].text;
  } else if (provider === 'OpenAI') {
    return data.choices[0].message.content;
  } else {
    return data.candidates[0].content.parts[0].text;
  }
}

// =============================================================================
// HELPER: renderFindings
// =============================================================================

function renderFindings(items) {
  endline();
  out('');
  out(bold('Results:'));
  out('');

  for (const item of items) {
    const status = STATUS[item.status];
    const glyph = status ? status.glyph : '?';
    const colorFn = status ? C[status.color] : C.text;
    const label = status ? pad(status.label, 6) : pad('', 6);

    out(
      `  ${colorFn(glyph)} ${C.dim(label)} ${bold(item.headline)}`
    );

    if (item.detail) {
      out(`    ${C.dim(wrap(item.detail, 72))}`);
    }

    if (item.was || item.now) {
      const parts = [];
      if (item.was) parts.push(`Was: ${C.dim(clip(item.was, 50))}`);
      if (item.now) parts.push(`Now: ${C.teal(clip(item.now, 50))}`);
      if (parts.length > 0) {
        out(`    ${C.dim(parts.join(' | '))}`);
      }
    }

    if (item.note) {
      out(`    ${C.amber('→')} ${C.dim(item.note)}`);
    }

    if (item.source) {
      out(`    ${C.dim(`Source: ${item.source}`)}`);
    }

    out('');
  }
}

// =============================================================================
// HELPER: renderSummary
// =============================================================================

function renderSummary(items, htmlPath) {
  const byStatus = {};
  for (const item of items) {
    byStatus[item.status] = (byStatus[item.status] || 0) + 1;
  }

  out('');
  out(bold('Summary:'));
  out('');

  for (const [key, status] of Object.entries(STATUS)) {
    const count = byStatus[key] || 0;
    const colorFn = C[status.color];
    out(`  ${colorFn(status.glyph)} ${pad(status.label, 6)} ${count}`);
  }

  const note = SUMMARY_NOTE(items);
  if (note) {
    out('');
    out(`  ${C.dim(note)}`);
  }

  if (htmlPath) {
    out('');
    out(`  ${C.teal('→')} HTML report written to ${C.bold(htmlPath)}`);
  }

  out('');
}

// =============================================================================
// HELPER: buildHTML
// =============================================================================

function buildHTML({ subject, body }) {
  const style = `
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 800px; margin: 0 auto; padding: 20px; background: #1a1a2e; color: #e0e0e0; }
    h1 { color: #e94560; border-bottom: 2px solid #e94560; padding-bottom: 10px; }
    .item { margin: 15px 0; padding: 15px; border-radius: 8px; background: #16213e; }
    .item.PASS { border-left: 4px solid #4caf50; }
    .item.WARN { border-left: 4px solid #ff9800; }
    .item.FAIL_CHECK { border-left: 4px solid #f44336; }
    .item.DEAD { border-left: 4px solid #9e9e9e; }
    .item.SCORE { border-left: 4px solid #00bcd4; }
    .item.FAIL { border-left: 4px solid #b71c1c; }
    .status { font-weight: bold; display: inline-block; width: 60px; }
    .headline { font-weight: bold; font-size: 1.1em; }
    .detail { margin: 8px 0; color: #b0b0b0; }
    .was-now { font-size: 0.9em; color: #888; }
    .note { color: #ff9800; margin-top: 5px; }
    .source { font-size: 0.85em; color: #666; }
    hr { border: 1px solid #333; margin: 30px 0; }
  `;

  const itemsHTML = body
    .map((item) => {
      const status = STATUS[item.status];
      const label = status ? status.label : 'UNKNOWN';
      const parts = [];
      if (item.was) parts.push(`Was: ${item.was}`);
      if (item.now) parts.push(`Now: ${item.now}`);

      return `
        <div class="item ${label}">
          <div><span class="status">${label}</span> <span class="headline">${item.headline}</span></div>
          <div class="detail">${item.detail}</div>
          ${parts.length ? `<div class="was-now">${parts.join(' | ')}</div>` : ''}
          ${item.note ? `<div class="note">→ ${item.note}</div>` : ''}
          ${item.source ? `<div class="source">Source: ${item.source}</div>` : ''}
        </div>
      `;
    })
    .join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${subject}</title>
<style>${style}</style>
</head>
<body>
<h1>${subject}</h1>
${itemsHTML}
</body>
</html>`;
}

// =============================================================================
// DEMO DATA
// =============================================================================

const DEMO = [
  {
    status: 'PASS',
    headline: 'File starts with a single H1 heading',
    detail:
      'The file begins with "# My API Documentation" which is the only H1 heading. This is correct for llms.txt format as it establishes the document title.',
    was: '# My API Documentation',
    now: '# My API Documentation',
    note: 'Keep this heading concise and descriptive.',
    source: 'llms.txt:1',
  },
  {
    status: 'PASS',
    headline: 'Blockquote summary present under H1',
    detail:
      'There is a blockquote element immediately following the H1 heading that summarizes the documentation set. This helps readers understand the scope at a glance.',
    was: '> Complete API reference for the MyAPI service, covering authentication, endpoints, and error handling.',
    now: '> Complete API reference for the MyAPI service, covering authentication, endpoints, and error handling.',
    note: 'Ensure the summary is 1-2 sentences that capture the essence.',
    source: 'llms.txt:2-3',
  },
  {
    status: 'WARN',
    headline: 'One URL uses relative path instead of absolute',
    detail:
      'The link to the authentication guide uses "/docs/auth" instead of a full URL like "https://example.com/docs/auth". Relative URLs are the most common defect in llms.txt files because they break when the file is consumed from a different context.',
    was: '- [Auth Guide](/docs/auth)',
    now: '- [Auth Guide](https://example.com/docs/auth)',
    note: 'Change all relative URLs to absolute URLs with scheme (https://).',
    source: 'llms.txt:10',
  },
  {
    status: 'FAIL_CHECK',
    headline: 'Duplicate URL found: https://example.com/api/users',
    detail:
      'The URL https://example.com/api/users appears twice in the file — once in the "Users" section and once in the "Admin" section. Duplicate URLs waste space and can confuse consumers who expect unique resources.',
    was: 'Two occurrences of the same URL',
    now: 'Each URL should appear only once',
    note: 'Remove the duplicate entry or consolidate the references.',
    source: 'llms.txt:15, llms.txt:22',
  },
  {
    status: 'DEAD',
    headline: 'URL https://example.com/old-endpoint returns 404',
    detail:
      'The URL https://example.com/old-endpoint was found in the file but returned HTTP 404 when checked. This endpoint may have been removed or moved without updating the llms.txt file.',
    was: '404 Not Found',
    now: 'Should return 200 OK',
    note: 'Update the URL to point to the current location or remove the entry.',
    source: 'https://example.com/old-endpoint',
  },
  {
    status: 'SCORE',
    headline: 'Overall validation score',
    detail:
      'Computed as passed checks over total checks. 4 out of 5 structure checks passed, and 1 out of 2 URLs resolved.',
    was: '71% (5/7)',
    now: 'Target: 100%',
    note: 'Fix the warnings and failures to improve the score.',
    source: '',
  },
];

// =============================================================================
// CORE VALIDATION LOGIC
// =============================================================================

async function run(P, input, sourceName) {
  const items = [];
  const lines = input.split('\n');

  // Check 1: File size
  line(`  ${bar(0, 8)} Checking file size...`);
  if (input.length > 100000) {
    items.push({
      status: 'FAIL_CHECK',
      headline: 'File exceeds 100KB limit',
      detail: `The file is ${(input.length / 1024).toFixed(1)}KB, which exceeds the 100KB recommended maximum for llms.txt files. Large files are harder to consume and may timeout.`,
      was: `${(input.length / 1024).toFixed(1)}KB`,
      now: '≤ 100KB',
      note: 'Split the file into multiple llms.txt files or remove unnecessary content.',
      source: sourceName,
    });
  } else {
    items.push({
      status: 'PASS',
      headline: 'File size is under 100KB',
      detail: `The file is ${(input.length / 1024).toFixed(1)}KB, well within the recommended limit.`,
      was: `${(input.length / 1024).toFixed(1)}KB`,
      now: '≤ 100KB',
      note: '',
      source: sourceName,
    });
  }

  // Check 2: Starts with H1
  line(`  ${bar(1, 8)} Checking H1 heading...`);
  const firstLine = lines[0] || '';
  const h1Match = firstLine.match(/^# (.+)/);
  if (h1Match) {
    items.push({
      status: 'PASS',
      headline: 'File starts with a single H1 heading',
      detail: `The file begins with "# ${h1Match[1]}" which is the correct format for llms.txt.`,
      was: firstLine,
      now: firstLine,
      note: '',
      source: `${sourceName}:1`,
    });
  } else {
    items.push({
      status: 'FAIL_CHECK',
      headline: 'File does not start with an H1 heading',
      detail: 'The first line should be a single H1 heading (e.g., "# My Documentation"). This is required for llms.txt format.',
      was: firstLine.slice(0, 80),
      now: '# Your Title Here',
      note: 'Add an H1 heading as the first line of the file.',
      source: `${sourceName}:1`,
    });
  }

  // Check 3: At least one section
  line(`  ${bar(2, 8)} Checking for sections...`);
  const h2Matches = input.match(/^## (.+)/gm);
  if (h2Matches && h2Matches.length > 0) {
    items.push({
      status: 'PASS',
      headline: 'File contains at least one section (H2)',
      detail: `Found ${h2Matches.length} section(s) under the H1 heading. Sections are required for organizing content.`,
      was: `${h2Matches.length} sections`,
      now: '≥ 1 section',
      note: '',
      source: sourceName,
    });
  } else {
    items.push({
      status: 'FAIL_CHECK',
      headline: 'File has no sections (H2 headings)',
      detail: 'The file should contain at least one H2 section under the H1 heading. Sections organize the content into logical groups.',
      was: '0 sections',
      now: '≥ 1 section',
      note: 'Add at least one H2 section heading.',
      source: sourceName,
    });
  }

  // Check 4: No skipped heading levels
  line(`  ${bar(3, 8)} Checking heading levels...`);
  const headingLines = lines.filter((l) => /^#{1,6}\s/.test(l));
  let hasSkippedLevel = false;
  for (let i = 1; i < headingLines.length; i++) {
    const prev = headingLines[i - 1].match(/^(#+)/)[1].length;
    const curr = headingLines[i].match(/^(#+)/)[1].length;
    if (curr > prev + 1) {
      hasSkippedLevel = true;
      break;
    }
  }
  if (hasSkippedLevel) {
    items.push({
      status: 'FAIL_CHECK',
      headline: 'Heading levels are skipped',
      detail: 'Headings should not skip levels (e.g., H1 → H3 without H2). This breaks the document hierarchy.',
      was: 'Skipped heading level detected',
      now: 'Sequential heading levels (H1, H2, H3, ...)',
      note: 'Insert the missing heading level or adjust the existing ones.',
      source: sourceName,
    });
  } else {
    items.push({
      status: 'PASS',
      headline: 'Heading levels are sequential',
      detail: 'No skipped heading levels detected. The document hierarchy is correct.',
      was: '',
      now: '',
      note: '',
      source: sourceName,
    });
  }

  // Check 5: All links are markdown format with absolute URLs
  line(`  ${bar(4, 8)} Checking link format...`);
  const linkRegex = /\[([^\]]+)\]\(([^)]+)\)/g;
  const links = [];
  let match;
  while ((match = linkRegex.exec(input)) !== null) {
    links.push({ text: match[1], url: match[2], index: match.index });
  }

  let hasRelativeUrl = false;
  let hasInvalidFormat = false;
  for (const link of links) {
    if (!link.url.startsWith('http://') && !link.url.startsWith('https://')) {
      hasRelativeUrl = true;
    }
  }

  // Check for non-markdown links (bare URLs)
  const bareUrlRegex = /(?<!\]\()https?:\/\/[^\s)]+/g;
  if (bareUrlRegex.test(input)) {
    hasInvalidFormat = true;
  }

  if (hasRelativeUrl) {
    items.push({
      status: 'WARN',
      headline: 'One or more URLs are relative instead of absolute',
      detail: 'Relative URLs (e.g., "/docs/api") will break when the llms.txt file is consumed from a different domain. All URLs should be absolute with a scheme.',
      was: 'Relative URLs found',
      now: 'All URLs should start with https://',
      note: 'Convert all relative URLs to absolute URLs.',
      source: sourceName,
    });
  } else {
    items.push({
      status: 'PASS',
      headline: 'All URLs are absolute with scheme',
      detail: 'Every URL in the file starts with http:// or https://, ensuring they work from any context.',
      was: '',
      now: '',
      note: '',
      source: sourceName,
    });
  }

  if (hasInvalidFormat) {
    items.push({
      status: 'WARN',
      headline: 'Bare URLs found outside markdown link syntax',
      detail: 'URLs should be wrapped in markdown link syntax: [text](url). Bare URLs are not valid llms.txt format.',
      was: 'Bare URLs detected',
      now: 'Use [text](url) format',
      note: 'Wrap all URLs in markdown link syntax.',
      source: sourceName,
    });
  }

  // Check 6: No duplicate URLs
  line(`  ${bar(5, 8)} Checking for duplicate URLs...`);
  const urls = links.map((l) => l.url);
  const seen = new Set();
  const duplicates = [];
  for (const url of urls) {
    if (seen.has(url)) {
      duplicates.push(url);
    }
    seen.add(url);
  }
  if (duplicates.length > 0) {
    items.push({
      status: 'FAIL_CHECK',
      headline: `Duplicate URL${duplicates.length > 1 ? 's' : ''} found: ${duplicates[0]}`,
      detail: `The URL "${duplicates[0]}" appears more than once in the file.${duplicates.length > 1 ? ` (${duplicates.length} total duplicates)` : ''} Duplicate entries waste space and confuse consumers.`,
      was: `${duplicates.length} duplicate(s)`,
      now: 'Each URL should appear only once',
      note: 'Remove duplicate entries or consolidate them.',
      source: sourceName,
    });
  } else {
    items.push({
      status: 'PASS',
      headline: 'No duplicate URLs found',
      detail: 'Every URL in the file is unique, which is the expected format.',
      was: '',
      now: '',
      note: '',
      source: sourceName,
    });
  }

  // Check 7: Blockquote summary under H1
  line(`  ${bar(6, 8)} Checking for blockquote summary...`);
  const secondLine = lines[1] || '';
  const thirdLine = lines[2] || '';
  const hasBlockquote =
    secondLine.startsWith('>') || thirdLine.startsWith('>');
  if (hasBlockquote) {
    items.push({
      status: 'PASS',
      headline: 'Blockquote summary present under H1',
      detail: 'A blockquote (starting with >) follows the H1 heading, providing a brief summary of the documentation.',
      was: '',
      now: '',
      note: '',
      source: `${sourceName}:2-3`,
    });
  } else {
    items.push({
      status: 'WARN',
      headline: 'No blockquote summary found under H1',
      detail: 'A blockquote under the H1 heading provides a useful summary of the documentation set. While not strictly required, it is recommended.',
      was: 'No blockquote found',
      now: '> A brief summary of your documentation',
      note: 'Consider adding a blockquote summary after the H1 heading.',
      source: sourceName,
    });
  }

  // Check 8: Fetch URLs (HEAD requests)
  line(`  ${bar(7, 8)} Checking URLs (HEAD requests)...`);
  const uniqueUrls = [...new Set(urls)];
  if (uniqueUrls.length > 0) {
    const results = await mapLimit(uniqueUrls, 6, async (url, idx) => {
      line(`  ${bar(7, 8)} Checking URL ${idx + 1}/${uniqueUrls.length}: ${clip(url, 40)}`);
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 5000);
        const response = await fetch(url, {
          method: 'HEAD',
          signal: controller.signal,
        });
        clearTimeout(timeout);
        return { url, status: response.status, ok: response.ok };
      } catch (err) {
        return { url, status: 0, ok: false, error: err.message };
      }
    });

    for (const result of results) {
      if (result.ok && result.status >= 200 && result.status < 300) {
        items.push({
          status: 'PASS',
          headline: `URL resolves: ${clip(result.url, 50)}`,
          detail: `The URL returned HTTP ${result.status}, which is a successful response.`,
          was: `${result.status}`,
          now: '2xx status',
          note: '',
          source: result.url,
        });
      } else {
        items.push({
          status: 'DEAD',
          headline: `URL failed: ${clip(result.url, 50)}`,
          detail: result.error
            ? `Network error: ${result.error}`
            : `The URL returned HTTP ${result.status}. This means the resource is not accessible.`,
          was: result.error ? 'Network error' : `${result.status}`,
          now: 'Should return 2xx status',
          note: 'Update the URL to point to a working resource or remove the entry.',
          source: result.url,
        });
      }
    }
  }

  // Calculate score
  line(`  ${bar(8, 8)} Calculating score...`);
  const passed = items.filter((i) => i.status === 'PASS').length;
  const total = items.length;
  const score = Math.round((passed / total) * 100);

  items.push({
    status: 'SCORE',
    headline: 'Overall validation score',
    detail: `Computed as passed checks over total checks. ${passed} out of ${total} checks passed.`,
    was: `${score}% (${passed}/${total})`,
    now: 'Target: 100%',
    note: 'Fix the warnings and failures to improve the score.',
    source: '',
  });

  return items;
}

// =============================================================================
// DEMO RUNNER
// =============================================================================

async function runDemo(writeHTML) {
  // Simulate progress
  for (let i = 0; i < 8; i++) {
    line(`  ${bar(i, 8)} Processing demo data...`);
    await new Promise((r) => setTimeout(r, 100));
  }
  endline();

  renderFindings(DEMO);

  if (writeHTML) {
    const html = buildHTML({
      subject: 'llms.txt Validator — Demo Report',
      body: DEMO,
    });
    const fs = require('fs');
    const path = './llms-txt-validator-demo.html';
    fs.writeFileSync(path, html, 'utf-8');
    renderSummary(DEMO, path);
  } else {
    renderSummary(DEMO, null);
  }
}

// =============================================================================
// FILE READER
// =============================================================================

function readFile(filePath) {
  const fs = require('fs');
  return fs.readFileSync(filePath, 'utf-8');
}

function readStdin() {
  return new Promise((resolve, reject) => {
    const chunks = [];
    process.stdin.setEncoding('utf-8');
    process.stdin.on('data', (chunk) => chunks.push(chunk));
    process.stdin.on('end', () => resolve(chunks.join('')));
    process.stdin.on('error', reject);
  });
}

// =============================================================================
// ENTRY POINT
// =============================================================================

async function main() {
  const args = process.argv.slice(2);

  if (args.length === 0 || args.includes('--help')) {
    out('');
    out(bold(PITCH));
    out('');
    out(bold('Usage:'));
    for (const [arg, desc] of USAGE) {
      out(`  ${pad(arg, 12)} ${desc}`);
    }
    out('');
    out(bold('Environment Variables:'));
    out(`  ${pad('ANTHROPIC_API_KEY', 20)} For Claude (recommended)`);
    out(`  ${pad('OPENAI_API_KEY', 20)} For GPT-4o`);
    out(`  ${pad('GEMINI_API_KEY', 20)} For Gemini`);
    out('');
    out(NO_SEARCH_NOTE);
    out('');
    return;
  }

  if (args.includes('--demo')) {
    const writeHTML = args.includes('--html');
    await runDemo(writeHTML);
    return;
  }

  const input = args[0];

  let text, sourceName;

  if (input === '-') {
    out('Reading from stdin...');
    text = await readStdin();
    sourceName = 'stdin';
  } else if (input.startsWith('http://') || input.startsWith('https://')) {
    sourceName = input;
    line(`  Fetching ${input}...`);
    try {
      const response = await fetch(input);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      text = await response.text();
      endline();
    } catch (err) {
      out(C.red(`Error fetching ${input}: ${err.message}`));
      process.exit(1);
    }
  } else {
    sourceName = input;
    try {
      text = readFile(input);
    } catch (err) {
      out(C.red(`Error reading file ${input}: ${err.message}`));
      process.exit(1);
    }
  }

  out('');
  out(bold(`Validating: ${sourceName}`));
  out('');

  const items = await run(null, text, sourceName);
  renderFindings(items);

  const html = buildHTML({
    subject: `llms.txt Validation Report — ${sourceName}`,
    body: items,
  });
  const fs = require('fs');
  const htmlPath = `./llms-txt-validator-report-${Date.now()}.html`;
  fs.writeFileSync(htmlPath, html, 'utf-8');
  renderSummary(items, htmlPath);
}

main().catch((err) => {
  out(C.red(`Fatal error: ${err.message}`));
  process.exit(1);
});
