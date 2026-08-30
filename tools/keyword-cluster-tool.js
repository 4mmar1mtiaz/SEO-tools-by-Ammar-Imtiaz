/*
 * www.ammarimtiaz.com
 * linkedin.com/in/ammarimtiaz
 * github.com/4mmar1mtiaz
 */

// node keyword-cluster-tool.js <input> or node keyword-cluster-tool.js --demo

// ---------- CONSTANTS ----------
const PITCH = 'Clusters keywords into intent-based groups for content strategy.';
const USAGE = [
  ['<file>', 'read keywords from a file (one per line)'],
  ['-', 'read keywords from stdin'],
  ['--demo', 'run with demo data, spend no money, make no network calls']
];

const STATUS = {
  BOFU: { glyph: 'B', color: null, label: 'BOFU' },
  MOFU: { glyph: 'M', color: null, label: 'MOFU' },
  TOFU: { glyph: 'T', color: null, label: 'TOFU' },
  UNPLACED: { glyph: '?', color: null, label: 'UNPLACED' },
  FAIL: { glyph: '!', color: null, label: 'FAIL' }
};

// Assign color functions after C is defined below, done in the entry section
const ITEM_NOUN = 'cluster';
const NOTE_LABEL = 'page type';
const NO_SEARCH_NOTE = 'This tool runs without a live search engine; keyword data is from your input only.';
const SUMMARY_NOTE = (items) => {
  const total = items.length;
  const placed = items.filter(i => i.status === 'BOFU' || i.status === 'MOFU' || i.status === 'TOFU').length;
  return `${placed} of ${total} clusters have an intent assigned.`;
};

// ---------- Color Functions ----------
const C = (() => {
  const codes = {
    green: '\x1b[32m',
    amber: '\x1b[33m',
    red: '\x1b[31m',
    teal: '\x1b[36m',
    dim: '\x1b[2m',
    reset: '\x1b[0m'
  };
  const wrap = (colorCode) => (text) => `${colorCode}${text}${codes.reset}`;
  return {
    green: wrap(codes.green),
    amber: wrap(codes.amber),
    red: wrap(codes.red),
    teal: wrap(codes.teal),
    dim: wrap(codes.dim),
    text: (text) => text
  };
})();

// Assign colors to STATUS keys
STATUS.BOFU.color = C.green;
STATUS.MOFU.color = C.amber;
STATUS.TOFU.color = C.teal;
STATUS.UNPLACED.color = C.amber;
STATUS.FAIL.color = C.red;

// ---------- Demo Data ----------
const DEMO = [
  {
    status: 'BOFU',
    headline: 'CRM Software – BOFU intent, primary: "best CRM for small business"',
    was: '',
    now: '5 keywords, summed volume: 14200',
    detail: 'Keywords like "best CRM for small business 2025", "affordable CRM for startups", "CRM for solopreneurs" indicate purchase-ready intent. These users compare features and pricing. The page type should be a comparison or landing page targeting buyers close to decision.',
    note: 'landing',
    source: ''
  },
  {
    status: 'MOFU',
    headline: 'Email Marketing – MOFU intent, primary: "email marketing automation tools"',
    was: '',
    now: '4 keywords, summed volume: 8900',
    detail: 'Keywords such as "email marketing automation tools", "email sequence builder", "newsletter platform comparison" show users researching solutions. They want education on features and benefits. Build a guide or comparison page that nurtures leads toward a decision.',
    note: 'guide',
    source: ''
  },
  {
    status: 'TOFU',
    headline: 'Social Media Strategy – TOFU intent, primary: "social media marketing tips"',
    was: '',
    now: '6 keywords, summed volume: 23400',
    detail: 'Broad informational queries like "social media marketing tips", "how to grow Instagram followers", "best posting schedule for LinkedIn" attract top-of-funnel visitors. These users seek general knowledge. Create blog posts or glossary entries to build awareness.',
    note: 'blog',
    source: ''
  },
  {
    status: 'BOFU',
    headline: 'Analytics Dashboard – BOFU intent, primary: "real-time analytics dashboard tool"',
    was: '',
    now: '3 keywords, summed volume: 5600',
    detail: 'Phrases like "real-time analytics dashboard tool", "dashboard for marketing metrics", "custom reporting software" indicate readiness to purchase. Users want concrete product functionality. A landing page with feature highlights and pricing works best.',
    note: 'landing',
    source: ''
  },
  {
    status: 'UNPLACED',
    headline: 'Unplaced: "content calendar app" (volume 3400)',
    was: '',
    now: '1 keyword unplaced',
    detail: 'This keyword did not fit any generated cluster. It may represent a missing intent group or ambiguous phrasing. Review manually and assign to an existing cluster or create a new one.',
    note: '',
    source: ''
  },
  {
    status: 'FAIL',
    headline: 'API Error – Claude returned rate limited on first attempt',
    was: '',
    now: 'Retry succeeded after 3 seconds',
    detail: 'The Anthropic API returned a 429 rate limit error. The request was retried and completed successfully on the second attempt. No data was lost, but the delay added 3 seconds to total runtime.',
    note: '',
    source: 'https://api.anthropic.com/v1/messages'
  }
];

// ---------- Helper Functions ----------

function parseJSON(text) {
  // First attempt: direct JSON.parse
  try {
    return JSON.parse(text);
  } catch (e) {
    // Second attempt: look for fenced JSON block ```json ... ```
    const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (fenceMatch) {
      try {
        return JSON.parse(fenceMatch[1].trim());
      } catch (e2) {
        // fall through
      }
    }
    // Third attempt: scan for outermost { ... }
    const start = text.indexOf('{');
    if (start !== -1) {
      let depth = 0;
      let inString = false;
      let escape = false;
      for (let i = start; i < text.length; i++) {
        const ch = text[i];
        if (escape) { escape = false; continue; }
        if (ch === '\\' && inString) { escape = true; continue; }
        if (ch === '"' && !escape) { inString = !inString; continue; }
        if (!inString) {
          if (ch === '{') depth++;
          else if (ch === '}') {
            depth--;
            if (depth === 0) {
              try {
                return JSON.parse(text.substring(start, i + 1));
              } catch (e3) {
                break;
              }
            }
          }
        }
      }
    }
    throw new Error(`Cannot parse JSON from: ${text.substring(0, 200)}...`);
  }
}

async function mapLimit(items, limit, fn) {
  const results = [];
  const running = [];
  let index = 0;
  while (index < items.length) {
    while (running.length < limit && index < items.length) {
      const idx = index++;
      const promise = fn(items[idx], idx).then((result) => {
        running.splice(running.indexOf(promise), 1);
        return result;
      });
      running.push(promise);
      results.push(promise);
    }
    if (running.length > 0) {
      await Promise.race(running);
    }
  }
  return Promise.all(results);
}

let currentLine = '';

function line(text) {
  // Clear previous line with carriage return and spaces if needed
  if (currentLine.length > text.length) {
    process.stdout.write('\r' + ' '.repeat(currentLine.length) + '\r');
  } else {
    process.stdout.write('\r');
  }
  process.stdout.write(text);
  currentLine = text;
}

function endline() {
  if (currentLine) {
    process.stdout.write('\n');
    currentLine = '';
  }
}

function out(text) {
  endline();
  console.log(text);
}

// Text formatting helpers
function bold(text) {
  return `\x1b[1m${text}\x1b[22m`;
}

function bar(i, total) {
  const width = 20;
  const filled = Math.floor((i / total) * width);
  const empty = width - filled;
  return '[' + '#'.repeat(filled) + '-'.repeat(empty) + ']';
}

function wrap(text, width) {
  const words = text.split(' ');
  const lines = [];
  let current = '';
  for (const word of words) {
    if (current.length + word.length + 1 > width) {
      lines.push(current.trim());
      current = word + ' ';
    } else {
      current += word + ' ';
    }
  }
  if (current.trim()) lines.push(current.trim());
  return lines.join('\n');
}

function clip(text, n) {
  if (text.length <= n) return text;
  return text.substring(0, n - 3) + '...';
}

function pad(text, n) {
  const str = String(text);
  if (str.length >= n) return str;
  return str + ' '.repeat(n - str.length);
}

// ---------- ask() function ----------
async function ask(P, { system, prompt, schema, search, maxTokens }) {
  const https = require('https');
  let apiKey = process.env.ANTHROPIC_API_KEY || process.env.OPENAI_API_KEY || process.env.GEMINI_API_KEY;
  let provider = '';

  if (process.env.ANTHROPIC_API_KEY) {
    provider = 'anthropic';
  } else if (process.env.OPENAI_API_KEY) {
    provider = 'openai';
  } else if (process.env.GEMINI_API_KEY) {
    provider = 'gemini';
  } else {
    throw new Error('No API key found. Set ANTHROPIC_API_KEY, OPENAI_API_KEY, or GEMINI_API_KEY.');
  }

  line(`  asking ${provider}...`);

  // Construct messages array
  const messages = [];
  if (system) {
    messages.push({ role: 'system', content: system });
  }
  if (schema) {
    messages.push({
      role: 'user',
      content: `${prompt}\n\nReturn JSON matching this schema:\n${JSON.stringify(schema, null, 2)}`
    });
  } else {
    messages.push({ role: 'user', content: prompt });
  }

  let body, url, headers;

  if (provider === 'anthropic') {
    url = 'https://api.anthropic.com/v1/messages';
    body = JSON.stringify({
      model: 'claude-sonnet-4-20250514',
      max_tokens: maxTokens || 4096,
      messages: messages.map(m => ({ role: m.role, content: m.content }))
    });
    headers = {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01'
    };
  } else if (provider === 'openai') {
    url = 'https://api.openai.com/v1/chat/completions';
    body = JSON.stringify({
      model: 'gpt-4o',
      max_tokens: maxTokens || 4096,
      messages: messages
    });
    headers = {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`
    };
  } else if (provider === 'gemini') {
    url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`;
    body = JSON.stringify({
      contents: [{
        parts: messages.map(m => ({ text: m.content }))
      }],
      generationConfig: {
        maxOutputTokens: maxTokens || 4096
      }
    });
    headers = { 'Content-Type': 'application/json' };
  }

  return new Promise((resolve, reject) => {
    const req = https.request(url, {
      method: 'POST',
      headers: headers
    }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          const parsed = JSON.parse(data);
          let text = '';
          if (provider === 'anthropic') {
            text = parsed.content?.[0]?.text || '';
          } else if (provider === 'openai') {
            text = parsed.choices?.[0]?.message?.content || '';
          } else if (provider === 'gemini') {
            text = parsed.candidates?.[0]?.content?.parts?.[0]?.text || '';
          }
          if (!text) {
            reject(new Error(`Empty response from ${provider}: ${data.substring(0, 200)}`));
          } else {
            resolve(text);
          }
        } catch (e) {
          reject(new Error(`Parse error: ${e.message}, body: ${data.substring(0, 200)}`));
        }
      });
    });
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

// ---------- renderFindings ----------
function renderFindings(items) {
  endline();
  const labelWidth = Math.max(...Object.values(STATUS).map(s => s.label.length));
  const paddedLabel = (statusKey) => pad(STATUS[statusKey].label, labelWidth);

  for (const item of items) {
    const status = STATUS[item.status] || STATUS.FAIL;
    const glyph = status.glyph;
    const color = status.color || C.text;
    const label = paddedLabel(item.status);
    out(`${color(`${glyph} ${label}`)}  ${item.headline}`);
    if (item.was && item.now) {
      out(`  was: ${C.dim(item.was)} → now: ${C.text(item.now)}`);
    } else if (item.now) {
      out(`  now: ${C.text(item.now)}`);
    }
    const detailLines = wrap(item.detail, 78).split('\n');
    for (const line of detailLines) {
      out(`  ${C.dim(line)}`);
    }
    if (item.note) {
      out(`  → ${C.teal(`${NOTE_LABEL}: ${item.note}`)}`);
    }
    if (item.source) {
      out(`  ${C.dim(`source: ${item.source}`)}`);
    }
    out(''); // blank line between items
  }
}

// ---------- renderSummary ----------
function renderSummary(items, htmlPath) {
  endline();
  const labelWidth = Math.max(...Object.values(STATUS).map(s => s.label.length));
  const paddedLabel = (statusKey) => pad(STATUS[statusKey].label, labelWidth);

  out(bold('Summary'));
  out('-'.repeat(40));

  const counts = {};
  for (const item of items) {
    counts[item.status] = (counts[item.status] || 0) + 1;
  }

  for (const [key, count] of Object.entries(counts)) {
    const status = STATUS[key] || STATUS.FAIL;
    const color = status.color || C.text;
    out(`${color(paddedLabel(key))}  ${count} ${count === 1 ? ITEM_NOUN : ITEM_NOUN + 's'}`);
  }

  out(`\n${bold('Total:')} ${items.length} ${items.length === 1 ? ITEM_NOUN : ITEM_NOUN + 's'}`);
  out(NO_SEARCH_NOTE);
  const note = SUMMARY_NOTE(items);
  if (note) out(note);
  if (htmlPath) {
    out(`\n${C.green('HTML report:')} ${htmlPath}`);
  }
}

// ---------- buildHTML ----------
function buildHTML({ subject, body }) {
  const styles = `
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; max-width: 800px; margin: 2rem auto; padding: 0 1rem; background: #f9f9f9; }
    h1 { color: #333; border-bottom: 2px solid #4a90d9; padding-bottom: 0.5rem; }
    h2 { color: #555; margin-top: 2rem; }
    .item { background: white; border-radius: 8px; padding: 1rem; margin: 1rem 0; box-shadow: 0 1px 3px rgba(0,0,0,0.1); }
    .status { display: inline-block; font-weight: bold; padding: 0.2rem 0.5rem; border-radius: 4px; font-size: 0.85rem; }
    .status-BOFU { background: #d4edda; color: #155724; }
    .status-MOFU { background: #fff3cd; color: #856404; }
    .status-TOFU { background: #d1ecf1; color: #0c5460; }
    .status-UNPLACED { background: #fff3cd; color: #856404; }
    .status-FAIL { background: #f8d7da; color: #721c24; }
    .headline { font-size: 1.1rem; margin: 0.5rem 0; }
    .detail { color: #666; line-height: 1.5; }
    .note { margin-top: 0.5rem; color: #4a90d9; font-style: italic; }
    .source { color: #999; font-size: 0.85rem; margin-top: 0.5rem; }
    .summary { background: white; border-radius: 8px; padding: 1rem; margin-top: 2rem; }
  `;

  const bodyContent = body.map(item => {
    const statusClass = `status-${item.status}`;
    const glyph = STATUS[item.status]?.glyph || '!';
    return `
      <div class="item">
        <div><span class="status ${statusClass}">${glyph} ${item.status}</span></div>
        <div class="headline">${item.headline}</div>
        ${item.was ? `<div><strong>was:</strong> ${item.was}</div>` : ''}
        ${item.now ? `<div><strong>now:</strong> ${item.now}</div>` : ''}
        <div class="detail">${item.detail}</div>
        ${item.note ? `<div class="note">→ ${NOTE_LABEL}: ${item.note}</div>` : ''}
        ${item.source ? `<div class="source">source: ${item.source}</div>` : ''}
      </div>
    `;
  }).join('\n');

  const summaryItems = Object.keys(STATUS).map(key => {
    const count = body.filter(i => i.status === key).length;
    return `<li>${key}: ${count}</li>`;
  }).join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${subject}</title>
  <style>${styles}</style>
</head>
<body>
  <h1>${subject}</h1>
  ${bodyContent}
  <div class="summary">
    <h2>Summary</h2>
    <ul>${summaryItems}</ul>
    <p>Total: ${body.length} ${body.length === 1 ? ITEM_NOUN : ITEM_NOUN + 's'}</p>
    <p>${NO_SEARCH_NOTE}</p>
    <p>${SUMMARY_NOTE(body)}</p>
  </div>
</body>
</html>`;
}

// ---------- runDemo ----------
async function runDemo(writeHTML) {
  line('  loading demo data...');
  await new Promise(r => setTimeout(r, 500));

  line('  analyzing demo keywords...');
  await new Promise(r => setTimeout(r, 800));
  endline();

  renderFindings(DEMO);

  let htmlPath = null;
  if (writeHTML) {
    const html = buildHTML({ subject: 'Keyword Cluster Tool – Demo Report', body: DEMO });
    const fs = require('fs');
    htmlPath = './keyword-cluster-tool-demo.html';
    fs.writeFileSync(htmlPath, html);
  }
  renderSummary(DEMO, htmlPath);
}

// ---------- run() ----------
async function run(P, input, sourceName) {
  const fs = require('fs');
  const path = require('path');

  line(`  reading input: ${sourceName}...`);
  const lines = input.split('\n')
    .map(l => l.trim())
    .filter(l => l.length > 0);

  if (lines.length === 0) {
    return [{
      status: 'FAIL',
      headline: 'No input keywords found',
      was: '',
      now: '0 keywords',
      detail: 'The input file or stdin contained no non-empty lines. Provide at least one keyword per line.',
      note: '',
      source: sourceName
    }];
  }

  // Parse keywords and volumes
  const keywords = lines.map(line => {
    const match = line.match(/^(.+?)\s+(\d+)$/);
    if (match) {
      return { keyword: match[1].trim(), volume: parseInt(match[2], 10) };
    }
    return { keyword: line.trim(), volume: 0 };
  });

  const uniqueKeywords = keywords.map(k => k.keyword);

  line(`  asking AI to cluster ${uniqueKeywords.length} keywords...`);

  const schema = {
    type: 'object',
    properties: {
      clusters: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            cluster: { type: 'string' },
            intent: { type: 'string', enum: ['BOFU', 'MOFU', 'TOFU'] },
            keywords: { type: 'array', items: { type: 'string' } },
            primary: { type: 'string' },
            page_type: { type: 'string', enum: ['landing', 'comparison', 'guide', 'glossary', 'blog'] }
          },
          required: ['cluster', 'intent', 'keywords', 'primary', 'page_type']
        }
      }
    },
    required: ['clusters']
  };

  let replyText;
  try {
    replyText = await ask(P, {
      system: `You are a keyword clustering assistant. Group the given keywords into intent-based clusters. Every keyword must appear in exactly one cluster. Return ONLY valid JSON matching the schema.`,
      prompt: `Cluster these keywords:\n\n${uniqueKeywords.join('\n')}`,
      schema,
      maxTokens: 12000
    });
  } catch (e) {
    return [{
      status: 'FAIL',
      headline: `API call failed: ${e.message}`,
      was: '',
      now: '',
      detail: `The attempt to cluster keywords via API failed. ${e.message}. No clusters were generated.`,
      note: '',
      source: ''
    }];
  }

  let data;
  try {
    data = parseJSON(replyText);
  } catch (e) {
    return [{
      status: 'FAIL',
      headline: 'Failed to parse API response',
      was: '',
      now: '',
      detail: `The API returned text that could not be parsed as JSON. Raw response: ${replyText.substring(0, 300)}`,
      note: '',
      source: ''
    }];
  }

  if (!data.clusters || !Array.isArray(data.clusters)) {
    return [{
      status: 'FAIL',
      headline: 'API response missing clusters array',
      was: '',
      now: '',
      detail: `Expected a "clusters" array in the API response, but got: ${JSON.stringify(Object.keys(data))}`,
      note: '',
      source: ''
    }];
  }

  // Verify all keywords are placed exactly once
  const placed = [];
  const placedMap = {};
  for (const cluster of data.clusters) {
    for (const kw of cluster.keywords) {
      if (placedMap[kw]) {
        placedMap[kw] = 2; // mark as duplicate
      } else {
        placedMap[kw] = 1;
        placed.push(kw);
      }
    }
  }

  const missing = uniqueKeywords.filter(kw => !placedMap[kw]);
  const dupes = Object.keys(placedMap).filter(kw => placedMap[kw] > 1);
  const extra = placed.filter(kw => !uniqueKeywords.includes(kw));

  const items = [];

  // Build cluster items
  for (const cluster of data.clusters) {
    const clusterKeywords = cluster.keywords.filter(kw => !dupes.includes(kw) && uniqueKeywords.includes(kw));
    let volumeSum = 0;
    const keywordObjs = clusterKeywords.map(kw => {
      const found = keywords.find(k => k.keyword === kw);
      return found || { keyword: kw, volume: 0 };
    });
    for (const k of keywordObjs) {
      volumeSum += k.volume;
    }

    items.push({
      status: cluster.intent,
      headline: `${cluster.cluster} – ${cluster.intent} intent, primary: "${cluster.primary}"`,
      was: '',
      now: `${clusterKeywords.length} keywords, summed volume: ${volumeSum}`,
      detail: `Keywords: ${clusterKeywords.slice(0, 5).join(', ')}${clusterKeywords.length > 5 ? `, +${clusterKeywords.length - 5} more` : ''}. Page type suggested: ${cluster.page_type}.`,
      note: cluster.page_type,
      source: ''
    });
  }

  // Add unplaced keywords as an item
  if (missing.length > 0) {
    let volumeSum = 0;
    for (const kw of missing) {
      const found = keywords.find(k => k.keyword === kw);
      if (found) volumeSum += found.volume;
    }
    items.push({
      status: 'UNPLACED',
      headline: `Unplaced: ${missing.slice(0, 3).join(', ')}${missing.length > 3 ? `, +${missing.length - 3} more` : ''}`,
      was: '',
      now: `${missing.length} keyword${missing.length > 1 ? 's' : ''} unplaced, summed volume: ${volumeSum}`,
      detail: `These keywords from the input were not placed into any cluster: ${missing.join(', ')}. They likely need a new cluster or manual assignment.`,
      note: '',
      source: ''
    });
  }

  // Add duplicate item if any
  if (dupes.length > 0) {
    items.push({
      status: 'FAIL',
      headline: `Duplicate placement: ${dupes.slice(0, 3).join(', ')}${dupes.length > 3 ? `, +${dupes.length - 3} more` : ''}`,
      was: '',
      now: `${dupes.length} keyword${dupes.length > 1 ? 's' : ''} placed more than once`,
      detail: `These keywords appeared in multiple clusters, violating the one-cluster-per-keyword rule: ${dupes.join(', ')}. Manual review needed.`,
      note: '',
      source: ''
    });
  }

  // Add extraneous item if any
  if (extra.length > 0) {
    items.push({
      status: 'FAIL',
      headline: `Extraneous keywords in response: ${extra.slice(0, 3).join(', ')}${extra.length > 3 ? `, +${extra.length - 3} more` : ''}`,
      was: '',
      now: `${extra.length} keyword${extra.length > 1 ? 's' : ''} not in input`,
      detail: `The API returned keywords that were not in the input: ${extra.join(', ')}. These were ignored.`,
      note: '',
      source: ''
    });
  }

  if (items.length === 0) {
    items.push({
      status: 'FAIL',
      headline: 'No clusters could be generated',
      was: '',
      now: '',
      detail: 'The API returned zero clusters. This may indicate an issue with the input or the model response.',
      note: '',
      source: ''
    });
  }

  return items;
}

// ---------- Entry Point ----------
async function main() {
  // Handle --help
  if (process.argv.includes('--help') || process.argv.includes('-h')) {
    console.log(`\n  ${bold(PITCH)}\n`);
    console.log(`  ${bold('Usage:')} node keyword-cluster-tool.js [${USAGE.map(u => u[0]).join(' | ')}]\n`);
    for (const [arg, desc] of USAGE) {
      console.log(`    ${pad(arg, 12)} ${desc}`);
    }
    console.log('');
    process.exit(0);
  }

  // Handle --demo
  if (process.argv.includes('--demo')) {
    await runDemo(true);
    process.exit(0);
  }

  // Read input
  let input;
  let sourceName;
  const arg = process.argv[2];

  if (!arg || arg === '-') {
    // Read from stdin
    sourceName = 'stdin';
    const fs = require('fs');
    input = fs.readFileSync(0, 'utf-8');
  } else {
    // Read from file
    sourceName = arg;
    try {
      const fs = require('fs');
      input = fs.readFileSync(arg, 'utf-8');
    } catch (e) {
      console.error(`Error reading file "${arg}": ${e.message}`);
      process.exit(1);
    }
  }

  // Check for API key
  if (!process.env.ANTHROPIC_API_KEY && !process.env.OPENAI_API_KEY && !process.env.GEMINI_API_KEY) {
    console.error('No API key found. Set ANTHROPIC_API_KEY, OPENAI_API_KEY, or GEMINI_API_KEY environment variable.');
    process.exit(1);
  }

  const P = {}; // placeholder object for ask()

  let items;
  try {
    items = await run(P, input, sourceName);
  } catch (e) {
    console.error(`Fatal error: ${e.message}`);
    process.exit(1);
  }

  renderFindings(items);

  // Generate HTML report
  const html = buildHTML({ subject: `Keyword Cluster Report – ${sourceName}`, body: items });
  const fs = require('fs');
  const htmlPath = './keyword-cluster-report.html';
  fs.writeFileSync(htmlPath, html);

  renderSummary(items, htmlPath);
}

main().catch(e => {
  console.error(`Unhandled error: ${e.message}`);
  process.exit(1);
});
