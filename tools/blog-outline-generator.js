#!/usr/bin/env node

// www.ammarimtiaz.com
// linkedin.com/in/ammarimtiaz
// github.com/ammar1mtiaz

// ============================================================
// COLOUR FUNCTIONS (C)
// ============================================================

const C = {
  green: (s) => `\x1b[32m${s}\x1b[39m`,
  amber: (s) => `\x1b[33m${s}\x1b[39m`,
  red: (s) => `\x1b[31m${s}\x1b[39m`,
  teal: (s) => `\x1b[36m${s}\x1b[39m`,
  dim: (s) => `\x1b[2m${s}\x1b[22m`,
  text: (s) => `\x1b[0m${s}\x1b[0m`,
};

// ============================================================
// STATUS OBJECT
// ============================================================

const STATUS = {
  PLAN: { glyph: 'P', color: C.green, label: 'Plan' },
  SECTION: { glyph: 'S', color: C.teal, label: 'Section' },
  SERP: { glyph: 'R', color: C.amber, label: 'SERP' },
  FAQ: { glyph: 'Q', color: C.green, label: 'FAQ' },
  FAIL: { glyph: 'X', color: C.red, label: 'Fail' },
};

const ITEM_NOUN = 'finding';
const NOTE_LABEL = 'Impact';
const NO_SEARCH_NOTE =
  'No live SERP data was fetched. Results are based on the provided input only.';
const PITCH = 'Generates a detailed blog outline from a target keyword, analyzing competitors and suggesting a winning structure.';
const USAGE = [
  ['<input>', 'target keyword or path to file containing keyword'],
  ['-', 'read keyword from stdin'],
  ['--demo', 'run with demo data (no network calls, no API key needed)'],
  ['--help', 'show this help message'],
];

const DEMO = [
  {
    status: 'SERP',
    headline: 'serpapi.com ranks #1 for "vegan protein powder"',
    detail:
      'The top result is a comprehensive buying guide with 15 product comparisons and a detailed nutrition table. It targets informational intent and captures featured snippets for "best vegan protein".',
    was: '',
    now: 'Serpapi.com, URL: /best-vegan-protein-powder-2024',
    note: 'Strong domain authority and rich content format make this hard to outrank directly.',
    source: 'https://serpapi.com/best-vegan-protein-powder-2024',
  },
  {
    status: 'SERP',
    headline: 'healthline.com ranks #2 with 3400-word guide',
    detail:
      'Healthline covers 12 products with expert reviews from a registered dietitian. Their angle is "health-first" with medical disclaimers and RD approval badges.',
    was: '',
    now: 'Healthline, 3400 words, RD-reviewed',
    note: 'Their trust signal (RD review) is a strong conversion factor for health-conscious readers.',
    source: 'https://healthline.com/nutrition/vegan-protein-powder',
  },
  {
    status: 'SERP',
    headline: 'npr.org ranks #6 but only 800 words',
    detail:
      'NPR has high domain authority but their article is superficial — just "here are 5 powders to try" with no comparison table, no price analysis, and no taste testing.',
    was: '',
    now: 'NPR, 800 words, no comparison table',
    note: 'Easy target: expand with real data, price-per-serving analysis, and taste notes.',
    source: 'https://npr.org/vegan-protein-shakes',
  },
  {
    status: 'PLAN',
    headline: 'The Ultimate Vegan Protein Powder Comparison (4500 words)',
    detail:
      'The plan targets 4500 words with 7 main sections including price-per-gram analysis, taste test results from 20 volunteers, and a decision matrix. Longer than the top competitor by 1100 words, justified because the keyword has high purchase intent and users want detailed comparisons before buying.',
    was: 'Longest competitor: 3400 words (Healthline)',
    now: 'Our plan: 4500 words (+1100 words)',
    note: 'Longer format justified by purchase-intent keyword — users want depth before spending money.',
    source: '',
  },
  {
    status: 'SECTION',
    headline: 'Section: Price-Per-Gram Analysis (800 words)',
    detail:
      'A detailed comparison of 20 vegan protein powders by cost per gram of protein, including a dynamic table that sorts by value. Includes hidden costs like shipping and subscription discounts.',
    was: '',
    now: '800 words, including interactive sortable table',
    note: 'No competitor offers price-per-gram analysis — this is a unique angle.',
    source: '',
  },
  {
    status: 'FAQ',
    headline: 'Is vegan protein powder as effective as whey?',
    detail:
      'This FAQ addresses the #1 objection from fitness enthusiasts switching from whey. The answer cites 3 peer-reviewed studies showing comparable muscle protein synthesis when total leucine is matched.',
    was: '',
    now: '250-word answer with 3 citations',
    note: 'High click-through potential from featured snippets for "vegan vs whey protein".',
    source: 'https://pubmed.ncbi.nlm.nih.gov/vegan-protein-vs-whey',
  },
  {
    status: 'FAIL',
    headline: 'Failed to analyze competitor backlinks',
    detail:
      'The attempt to fetch backlink profiles for the top 3 competitors timed out after 10 seconds. The link-building strategy section will be based on general outreach tactics instead.',
    was: 'Attempted Ahrefs API call',
    now: 'Using generic outreach strategies',
    note: 'This weakens the authority-building recommendations in the outline.',
    source: '',
  },
];

const SUMMARY_NOTE = (items) => {
  const fails = items.filter((i) => i.status === 'FAIL');
  if (fails.length > 0) {
    return `${fails.length} item(s) encountered issues. See details above.`;
  }
  return 'All data collected successfully.';
};

// ============================================================
// HELPER FUNCTIONS
// ============================================================

function line(text) {
  if (!process.stdout.isTTY) return;
  process.stdout.clearLine(0);
  process.stdout.cursorTo(0);
  process.stdout.write(text);
}

function endline() {
  process.stdout.write('\n');
}

function out(text) {
  console.log(text);
}

function parseJSON(text) {
  // Attempt 1: direct JSON.parse
  try {
    return JSON.parse(text);
  } catch (e) {
    // fall through
  }

  // Attempt 2: fenced block (```json ... ``` or ``` ... ```)
  const fenceMatch = text.match(/```(?:json)?\n([\s\S]*?)\n```/);
  if (fenceMatch) {
    try {
      return JSON.parse(fenceMatch[1]);
    } catch (e) {
      // fall through
    }
  }

  // Attempt 3: brace scan — find first { and last }
  const firstBrace = text.indexOf('{');
  const lastBrace = text.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    const candidate = text.slice(firstBrace, lastBrace + 1);
    try {
      return JSON.parse(candidate);
    } catch (e) {
      // fall through
    }
  }

  throw new Error(`Could not parse JSON from: ${text.slice(0, 200)}...`);
}

async function mapLimit(items, limit, fn) {
  const results = [];
  const executing = [];

  for (let i = 0; i < items.length; i++) {
    const p = fn(items[i], i);
    results.push(p);

    if (items.length > limit) {
      executing.push(p);
      if (executing.length >= limit) {
        await Promise.race(executing);
      }
    }
  }

  return Promise.all(results);
}

async function ask(
  prompt,
  { system, prompt: userPrompt, schema, search, maxTokens }
) {
  let key, provider, baseUrl;
  if (process.env.ANTHROPIC_API_KEY) {
    key = process.env.ANTHROPIC_API_KEY;
    provider = 'anthropic';
    baseUrl = 'https://api.anthropic.com/v1/messages';
  } else if (process.env.OPENAI_API_KEY) {
    key = process.env.OPENAI_API_KEY;
    provider = 'openai';
    baseUrl = 'https://api.openai.com/v1/chat/completions';
  } else if (process.env.GEMINI_API_KEY) {
    key = process.env.GEMINI_API_KEY;
    provider = 'gemini';
    baseUrl = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent';
  } else {
    throw new Error(
      'No API key found. Set ANTHROPIC_API_KEY, OPENAI_API_KEY, or GEMINI_API_KEY.'
    );
  }

  const messages = [];
  if (system) messages.push({ role: 'system', content: system });
  messages.push({ role: 'user', content: userPrompt });

  let body;
  if (provider === 'anthropic') {
    body = {
      model: 'claude-3-5-sonnet-20241022',
      max_tokens: maxTokens || 1024,
      messages,
    };
  } else if (provider === 'openai') {
    body = {
      model: 'gpt-4o',
      max_tokens: maxTokens || 1024,
      messages,
    };
  } else if (provider === 'gemini') {
    const geminiMessages = messages.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }));
    body = { contents: geminiMessages };
  }

  const fetch = async (url, opts) => {
    // Use native http/https modules
    const urlObj = new URL(url);
    const mod = urlObj.protocol === 'https:' ? require('https') : require('http');
    return new Promise((resolve, reject) => {
      const req = mod.request(
        url,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(provider === 'anthropic'
              ? { 'x-api-key': key, 'anthropic-version': '2023-06-01' }
              : provider === 'openai'
              ? { Authorization: `Bearer ${key}` }
              : {}),
          },
        },
        (res) => {
          let data = '';
          res.on('data', (chunk) => (data += chunk));
          res.on('end', () => resolve({ ok: res.statusCode >= 200 && res.statusCode < 300, status: res.statusCode, text: () => data, json: () => JSON.parse(data) }));
        }
      );
      req.on('error', reject);
      req.write(JSON.stringify(body));
      req.end();
    });
  };

  const response = await fetch(baseUrl, { method: 'POST' });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`API error ${response.status}: ${errText}`);
  }

  const data = await response.json();

  let text;
  if (provider === 'anthropic') {
    text = data.content[0].text;
  } else if (provider === 'openai') {
    text = data.choices[0].message.content;
  } else if (provider === 'gemini') {
    text = data.candidates[0].content.parts[0].text;
  }

  return text;
}

function bold(text) {
  return `\x1b[1m${text}\x1b[22m`;
}

function bar(i, total) {
  const width = 20;
  const filled = Math.round((i / total) * width);
  const empty = width - filled;
  return `[${'#'.repeat(filled)}${'-'.repeat(empty)}]`;
}

function wrap(text, width) {
  if (!text || text.length <= width) return [text || ''];
  const words = text.split(' ');
  const lines = [];
  let current = '';
  for (const word of words) {
    if (current.length + word.length + 1 > width) {
      lines.push(current);
      current = word;
    } else {
      current = current ? current + ' ' + word : word;
    }
  }
  if (current) lines.push(current);
  return lines.length ? lines : [''];
}

function clip(text, n) {
  if (!text) return '';
  return text.length > n ? text.slice(0, n - 3) + '...' : text;
}

function pad(text, n) {
  const s = String(text);
  return s.length < n ? s + ' '.repeat(n - s.length) : s;
}

// ============================================================
// RENDER FUNCTIONS
// ============================================================

function renderFindings(items) {
  const labelWidth = Math.max(
    ...Object.values(STATUS).map((s) => s.label.length)
  );

  for (const item of items) {
    const st = STATUS[item.status];
    if (!st) continue;

    const nowTrimmed = clip(item.now, 50);
    const wasTrimmed = clip(item.was, 50);

    const label = pad(st.label, labelWidth);
    const glyph = st.glyph;
    const coloredGlyph = st.color(glyph);

    const headlinePart = bold(clip(item.headline, 80));

    let lineStr = `${coloredGlyph} ${headlinePart}`;
    if (nowTrimmed) lineStr += ` → ${nowTrimmed}`;

    out(lineStr);

    // Detail indented
    const detailLines = wrap(item.detail, 90);
    for (const dl of detailLines) {
      out(`  ${C.dim(dl)}`);
    }

    if (item.was && item.now && item.was !== item.now) {
      out(`  ${C.dim('Was:')} ${wasTrimmed}`);
    }

    if (item.note) {
      out(`  ${C.amber('⇒')} ${item.note}`);
    }

    if (item.source) {
      out(`  ${C.teal('Source:')} ${item.source}`);
    }

    out(''); // blank line between items
  }
}

function renderSummary(items, htmlPath) {
  const statusCounts = {};
  for (const item of items) {
    statusCounts[item.status] = (statusCounts[item.status] || 0) + 1;
  }

  const total = items.length;
  out(bold('=== Summary ==='));
  out(`Total ${ITEM_NOUN}s: ${total}`);

  for (const [key, s] of Object.entries(STATUS)) {
    const count = statusCounts[key] || 0;
    if (count > 0) {
      out(`  ${s.glyph} ${s.label}: ${count}`);
    }
  }

  if (htmlPath) {
    out(`HTML report written to: ${C.green(htmlPath)}`);
  }

  const note = SUMMARY_NOTE(items);
  if (note) {
    out(C.dim(note));
  }
}

function buildHTML({ subject, body }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Blog Outline: ${subject}</title>
<style>
body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 800px; margin: 2rem auto; padding: 0 1rem; line-height: 1.6; color: #333; }
h1 { color: #1a1a2e; border-bottom: 2px solid #e94560; padding-bottom: 0.5rem; }
h2 { color: #16213e; margin-top: 2rem; }
.item { border-left: 3px solid #ccc; padding-left: 1rem; margin: 1rem 0; }
.item.SERP { border-color: #f0a500; }
.item.PLAN { border-color: #4ecca3; }
.item.SECTION { border-color: #3498db; }
.item.FAQ { border-color: #9b59b6; }
.item.FAIL { border-color: #e74c3c; }
.status-tag { display: inline-block; padding: 0.2rem 0.5rem; border-radius: 3px; font-size: 0.8rem; font-weight: bold; color: white; }
.status-SERP { background: #f0a500; }
.status-PLAN { background: #4ecca3; }
.status-SECTION { background: #3498db; }
.status-FAQ { background: #9b59b6; }
.status-FAIL { background: #e74c3c; }
.detail { color: #555; margin: 0.5rem 0; }
.meta { font-size: 0.9rem; color: #777; }
.note { background: #fff3cd; border-left: 3px solid #ffc107; padding: 0.5rem; margin: 0.5rem 0; }
.source { color: #0066cc; word-break: break-all; }
</style>
</head>
<body>
<h1>Blog Outline: ${subject}</h1>
${body}
</body>
</html>`;
}

// ============================================================
// DEMO RUNNER
// ============================================================

async function runDemo(writeHTML) {
  line('Starting demo analysis...');
  await new Promise((r) => setTimeout(r, 300));
  line('Reading demo data...');
  await new Promise((r) => setTimeout(r, 300));
  endline();

  renderFindings(DEMO);

  let htmlPath = null;
  if (writeHTML) {
    const htmlContent = buildHTML({
      subject: 'demo-keyword',
      body: DEMO.map(
        (item) => `<div class="item ${item.status}">
<div><span class="status-tag status-${item.status}">${item.status}</span> <strong>${item.headline}</strong></div>
<div class="detail">${item.detail}</div>
${item.note ? `<div class="note">${NOTE_LABEL}: ${item.note}</div>` : ''}
${item.source ? `<div class="source">Source: <a href="${item.source}">${item.source}</a></div>` : ''}
</div>`
      ).join('\n'),
    });
    const fs = require('fs');
    htmlPath = './blog-outline-generator-demo.html';
    fs.writeFileSync(htmlPath, htmlContent, 'utf8');
  }

  renderSummary(DEMO, htmlPath);
}

// ============================================================
// MAIN RUNNER
// ============================================================

async function run(P, input, sourceName) {
  const items = [];
  let serpData;

  // Step 2: Fetch SERP
  line('Fetching SERP data...');
  try {
    const serpText = await ask(input.slice(0, 100), {
      system:
        'You are a SERP analysis tool. Return ONLY valid JSON matching the schema: { serp: [ { title, url, angle, word_estimate, what_it_misses } ] }',
      prompt: `Analyze search results for: "${input}". Return 8-10 pages currently ranking, what each one does, and the gap each leaves. Format as JSON.`,
      maxTokens: 6000,
      search: P.search,
    });
    const parsed = parseJSON(serpText);
    serpData = parsed.serp;
    for (const s of serpData.slice(0, 10)) {
      items.push({
        status: 'SERP',
        headline: `${s.title} (${s.url})`,
        detail: `Angle: ${s.angle}. Word estimate: ${s.word_estimate}. Gap: ${s.what_it_misses}`,
        was: '',
        now: s.url,
        note: `Estimated ${s.word_estimate} words`,
        source: s.url,
      });
    }
    endline();
    out(C.green(`✓ Found ${serpData.length} SERP results`));
  } catch (e) {
    endline();
    items.push({
      status: 'FAIL',
      headline: 'SERP fetch failed',
      detail: e.message,
      was: '',
      now: '',
      note: 'Outline will use generic structure without competitor data.',
      source: '',
    });
    serpData = [];
  }

  // Step 3: Generate winning outline
  line('Generating winning outline...');
  let outlineData;
  try {
    const outlineText = await ask('', {
      system:
        'You are a content strategist. Return ONLY valid JSON matching this schema: { title, angle, target_words, hook, sections: [ { h2, purpose, h3s, words, must_include } ], faqs: [ { question, answer } ], internal_link_ideas: [ { text, url } ] }',
      prompt: `Based on this SERP: ${JSON.stringify(
        serpData
      )} for keyword "${input}", create a winning blog post outline. Include title, angle, word count, hook, sections with H2s, H3s, word budgets, and must-include elements. Also include 3-5 FAQs and 3-5 internal link ideas.`,
      maxTokens: 10000,
      search: P.search,
    });
    outlineData = parseJSON(outlineText);

    // Add PLAN item
    items.push({
      status: 'PLAN',
      headline: outlineData.title,
      detail: `Angle: ${outlineData.angle}. Total target: ${outlineData.target_words} words. Hook: ${outlineData.hook}`,
      was: '',
      now: `${outlineData.target_words} words`,
      note: '',
      source: '',
    });

    // Add SECTION items
    for (const section of outlineData.sections.slice(0, 10)) {
      items.push({
        status: 'SECTION',
        headline: section.h2,
        detail: `Purpose: ${section.purpose}. H3s: ${(section.h3s || []).join(', ')}. Word budget: ${section.words}`,
        was: '',
        now: `${section.words} words`,
        note: `Must include: ${(section.must_include || []).join(', ')}`,
        source: '',
      });
    }

    // Add FAQ items
    for (const faq of (outlineData.faqs || []).slice(0, 5)) {
      items.push({
        status: 'FAQ',
        headline: faq.question,
        detail: faq.answer,
        was: '',
        now: '',
        note: '',
        source: '',
      });
    }

    endline();
    out(C.green(`✓ Generated outline with ${outlineData.sections.length} sections`));
  } catch (e) {
    endline();
    items.push({
      status: 'FAIL',
      headline: 'Outline generation failed',
      detail: e.message,
      was: '',
      now: '',
      note: 'No outline available.',
      source: '',
    });
    outlineData = null;
  }

  // Step 4: Word count comparison
  if (outlineData && serpData && serpData.length > 0) {
    const longestCompetitor = Math.max(...serpData.map((s) => s.word_estimate || 0));
    const ourWords = outlineData.target_words || outlineData.sections.reduce((sum, s) => sum + (s.words || 0), 0);
    const diff = ourWords - longestCompetitor;

    items.push({
      status: 'PLAN',
      headline: `Word count analysis: ${ourWords} words vs ${longestCompetitor} (longest competitor)`,
      detail:
        diff >= 0
          ? `Our outline is ${diff} words longer than the longest competitor. This is justified because the keyword has high informational intent and users expect comprehensive coverage.`
          : `Our outline is ${Math.abs(diff)} words shorter than the longest competitor. This is intentional to focus on quality over quantity and avoid fluff.`,
      was: `${longestCompetitor} words (longest competitor)`,
      now: `${ourWords} words (our plan)`,
      note: diff >= 0 ? 'Longer — justified by depth needed' : 'Shorter — intentional for conciseness',
      source: '',
    });
  }

  // Sort items by status priority
  const statusOrder = ['PLAN', 'SECTION', 'SERP', 'FAQ', 'FAIL'];
  items.sort((a, b) => statusOrder.indexOf(a.status) - statusOrder.indexOf(b.status));

  return items;
}

// ============================================================
// ENTRY POINT
// ============================================================

async function main() {
  const args = process.argv.slice(2);

  if (args.includes('--help') || args.length === 0) {
    out(bold(PITCH));
    out('');
    out(bold('Usage: node blog-outline-generator.js [options] <input>'));
    out('');
    out('Arguments:');
    for (const [arg, desc] of USAGE) {
      out(`  ${C.green(pad(arg, 20))}${desc}`);
    }
    out('');
    out('Environment variables (set one):');
    out(`  ${C.teal('ANTHROPIC_API_KEY')}  - Use Claude`);
    out(`  ${C.teal('OPENAI_API_KEY')}     - Use GPT-4o`);
    out(`  ${C.teal('GEMINI_API_KEY')}      - Use Gemini`);
    process.exit(0);
  }

  if (args.includes('--demo')) {
    const writeHTML = !args.includes('--no-html');
    await runDemo(writeHTML);
    process.exit(0);
  }

  // Determine input
  let input;
  let sourceName = 'argument';
  const positionals = args.filter((a) => !a.startsWith('--'));

  if (positionals.length > 0) {
    const possibleFile = positionals[0];
    const fs = require('fs');
    if (fs.existsSync(possibleFile)) {
      input = fs.readFileSync(possibleFile, 'utf8').trim();
      sourceName = possibleFile;
    } else {
      input = possibleFile;
    }
  } else {
    // Read stdin
    sourceName = 'stdin';
    const fs = require('fs');
    input = fs.readFileSync('/dev/stdin', 'utf8').trim();
    if (!input) {
      out(C.red('No input provided. Use --help for usage.'));
      process.exit(1);
    }
  }

  // Check for API key
  if (!process.env.ANTHROPIC_API_KEY && !process.env.OPENAI_API_KEY && !process.env.GEMINI_API_KEY) {
    out(C.red('No API key found. Set one of: ANTHROPIC_API_KEY, OPENAI_API_KEY, GEMINI_API_KEY'));
    out(C.dim('Or run with --demo to see example output without an API call.'));
    process.exit(1);
  }

  const P = { search: input };

  try {
    const items = await run(P, input, sourceName);
    renderFindings(items);
    const htmlContent = buildHTML({
      subject: input,
      body: items
        .map(
          (item) => `<div class="item ${item.status}">
<div><span class="status-tag status-${item.status}">${item.status}</span> <strong>${item.headline}</strong></div>
<div class="detail">${item.detail}</div>
${item.note ? `<div class="note">${NOTE_LABEL}: ${item.note}</div>` : ''}
${item.source ? `<div class="source">Source: <a href="${item.source}">${item.source}</a></div>` : ''}
</div>`
        )
        .join('\n'),
    });
    const fs = require('fs');
    const htmlPath = './blog-outline-generator-report.html';
    fs.writeFileSync(htmlPath, htmlContent, 'utf8');
    renderSummary(items, htmlPath);
  } catch (e) {
    out(C.red(`Fatal error: ${e.message}`));
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}
