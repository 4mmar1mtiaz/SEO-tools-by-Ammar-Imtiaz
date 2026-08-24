#!/usr/bin/env node

// www.ammarimtiaz.com
// linkedin.com/in/ammarimtiaz
// github.com/ammar1mtiaz

// ============================================================
// COLOUR HELPERS
// ============================================================

const C = (() => {
  const esc = (code) => (s) => `\x1b[${code}m${s}\x1b[0m`;
  return {
    green: esc('32'),
    amber: esc('33'),
    red: esc('31'),
    teal: esc('36'),
    dim: esc('2'),
    text: (s) => s,
  };
})();

// ============================================================
// TEXT HELPERS
// ============================================================

function bold(text) {
  return `\x1b[1m${text}\x1b[0m`;
}

function bar(i, total) {
  const width = 20;
  const filled = Math.round((i / total) * width);
  return '[' + '#'.repeat(filled) + '-'.repeat(width - filled) + ']';
}

function wrap(text, width) {
  if (!text) return '';
  const words = text.split(/\s+/);
  const lines = [];
  let line = '';
  for (const word of words) {
    if (line.length + word.length + 1 > width) {
      lines.push(line);
      line = word;
    } else {
      line = line ? line + ' ' + word : word;
    }
  }
  if (line) lines.push(line);
  return lines.join('\n');
}

function clip(text, n) {
  if (!text) return '';
  if (text.length <= n) return text;
  return text.slice(0, n - 1) + '…';
}

function pad(text, n) {
  const s = String(text);
  return s + ' '.repeat(Math.max(0, n - s.length));
}

// ============================================================
// PROGRESS LINE
// ============================================================

let _progressLineLength = 0;

function line(text) {
  process.stdout.write('\r' + ' '.repeat(_progressLineLength) + '\r');
  process.stdout.write(text);
  _progressLineLength = text.length;
}

function endline() {
  process.stdout.write('\n');
  _progressLineLength = 0;
}

// ============================================================
// OUTPUT
// ============================================================

function out(text) {
  console.log(text);
}

// ============================================================
// JSON PARSER WITH FALLBACKS
// ============================================================

function parseJSON(text) {
  // First attempt: direct parse
  try {
    return JSON.parse(text);
  } catch (e) {
    // not valid JSON
  }

  // Second attempt: extract from fenced code block (```json ... ```)
  const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fenceMatch) {
    try {
      return JSON.parse(fenceMatch[1].trim());
    } catch (e) {
      // fall through
    }
  }

  // Third attempt: brace-scan (find first '{' and last '}')
  const firstBrace = text.indexOf('{');
  const lastBrace = text.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    try {
      return JSON.parse(text.slice(firstBrace, lastBrace + 1));
    } catch (e) {
      // fall through
    }
  }

  throw new Error('parseJSON: could not parse text as JSON');
}

// ============================================================
// HTTP REQUEST (ask)
// ============================================================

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

  const provider = process.env.ANTHROPIC_API_KEY
    ? 'anthropic'
    : process.env.OPENAI_API_KEY
    ? 'openai'
    : 'gemini';

  let url, headers, body;

  if (provider === 'anthropic') {
    url = 'https://api.anthropic.com/v1/messages';
    headers = {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    };
    const messages = [];
    if (system) messages.push({ role: 'user', content: system });
    messages.push({ role: 'user', content: prompt });
    // include schema description in system prompt if schema provided
    let systemPrompt = system || '';
    if (schema) {
      systemPrompt +=
        '\n\nYour response MUST be valid JSON matching this schema:\n' +
        JSON.stringify(schema, null, 2);
    }
    body = JSON.stringify({
      model: 'claude-3-5-sonnet-20241022',
      max_tokens: maxTokens || 4096,
      system: systemPrompt,
      messages,
    });
  } else if (provider === 'openai') {
    url = 'https://api.openai.com/v1/chat/completions';
    headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    };
    const messages = [];
    if (system) messages.push({ role: 'system', content: system });
    if (schema) {
      messages.push({
        role: 'system',
        content:
          'Your response MUST be valid JSON matching this schema:\n' +
          JSON.stringify(schema, null, 2),
      });
    }
    messages.push({ role: 'user', content: prompt });
    body = JSON.stringify({
      model: 'gpt-4o',
      max_tokens: maxTokens || 4096,
      messages,
    });
  } else {
    // gemini
    url = `https://generativelanguage.googleapis.com/v1/models/gemini-2.0-flash:generateContent?key=${apiKey}`;
    headers = { 'Content-Type': 'application/json' };
    let contents = [];
    if (system) contents.push({ role: 'user', parts: [{ text: system }] });
    if (schema) {
      contents.push({
        role: 'user',
        parts: [
          {
            text:
              'Your response MUST be valid JSON matching this schema:\n' +
              JSON.stringify(schema, null, 2),
          },
        ],
      });
    }
    contents.push({ role: 'user', parts: [{ text: prompt }] });
    body = JSON.stringify({
      contents,
      generationConfig: { maxOutputTokens: maxTokens || 4096 },
    });
  }

  line(`📡 Calling ${C.teal(provider)}...`);
  const response = await fetch(url, { method: 'POST', headers, body });
  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`API error ${response.status}: ${errText}`);
  }
  const data = await response.json();

  // Extract text based on provider
  let text = '';
  if (provider === 'anthropic') {
    text = data.content?.[0]?.text || '';
  } else if (provider === 'openai') {
    text = data.choices?.[0]?.message?.content || '';
  } else {
    text = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
  }

  if (!text) {
    throw new Error('API returned empty response');
  }
  endline();
  return text;
}

// ============================================================
// MAP LIMIT
// ============================================================

async function mapLimit(items, limit, fn) {
  const results = [];
  const executing = [];
  for (let i = 0; i < items.length; i++) {
    const p = Promise.resolve().then(() => fn(items[i], i));
    results.push(p);
    if (limit <= items.length) {
      const e = p.then(() => executing.splice(executing.indexOf(e), 1));
      executing.push(e);
      if (executing.length >= limit) {
        await Promise.race(executing);
      }
    }
  }
  return Promise.all(results);
}

// ============================================================
// STATUS OBJECT
// ============================================================

const statusKeys = ['BRIEF', 'HEADING', 'ENTITY', 'QUESTION', 'FAIL'];

const STATUS = {
  BRIEF: { glyph: '>', color: C.teal, label: 'Brief' },
  HEADING: { glyph: '+', color: C.green, label: 'Heading' },
  ENTITY: { glyph: '*', color: C.amber, label: 'Entity' },
  QUESTION: { glyph: '?', color: C.teal, label: 'Question' },
  FAIL: { glyph: 'x', color: C.red, label: 'Fail' },
};

// ============================================================
// CONSTANTS
// ============================================================

const PITCH = 'Generates a content brief with keyword analysis, outline, entities, and questions.';
const USAGE = [
  ['<keyword> [site]', 'analyze the keyword and optional site'],
  ['-', 'read keyword from stdin'],
  ['--demo', 'see demo output without API calls'],
  ['--help', 'show this help'],
];

const ITEM_NOUN = 'finding';
const NOTE_LABEL = 'Note';
const NO_SEARCH_NOTE = 'No live search performed; using demo data.';
const SUMMARY_NOTE = (items) => {
  const fails = items.filter((i) => i.status === 'FAIL').length;
  if (fails) return `${C.red(String(fails))} finding(s) need attention.`;
  return `${C.green('All')} findings validated.`;
};

// ============================================================
// DEMO DATA
// ============================================================

const DEMO = [
  {
    status: 'BRIEF',
    headline: 'Keyword: "best running shoes for flat feet"',
    was: '',
    now: 'Informational intent, angle: "comfort & stability", target 2500 words',
    detail:
      'The keyword shows strong purchase intent but primarily informational. Searchers want comparisons and recommendations. The angle focuses on cushioning and arch support features.',
    note: 'Target word count aligns with top 10 results (2200-2800 words).',
    source: 'https://example.com/running-shoes-flat-feet',
  },
  {
    status: 'HEADING',
    headline: 'Missing H2: "How to Choose Running Shoes for Flat Feet"',
    was: '',
    now: 'Added as H2 covering selection criteria, fitting tips, and pronation types',
    detail:
      'Competitors all have a dedicated selection guide. This H2 addresses the core user need: making a purchase decision. Includes 3 H3s: arch type, cushion level, and brand fit.',
    note: 'Expected to capture 40% of organic clicks from this section.',
    source: 'https://example.com/guides/running-shoe-selection',
  },
  {
    status: 'HEADING',
    headline: 'Added H3: "Best Insoles for Flat Feet"',
    was: '',
    now: 'Nested under "Accessories" H2 with 120-word budget',
    detail:
      'Users frequently search for insole recommendations alongside shoes. This H3 addresses a common follow-up query. Adds ~15% to the section depth without bloating the main content.',
    note: 'Ties to affiliate opportunity for insoles (commission rate 8-12%).',
    source: '',
  },
  {
    status: 'ENTITY',
    headline: 'Key Entities: motion control, arch support, pronation, cushioning',
    was: '',
    now: '17 entities identified, 3 missing from current draft',
    detail:
      'The content must mention specific stability features (medial post, heel counter) and brand names like Brooks, ASICS, New Balance. Missing "orthotic-friendly" as a term users search for.',
    note: 'Add orthotic-friendly to the shoe features section.',
    source: 'https://example.com/entity-research/running',
  },
  {
    status: 'QUESTION',
    headline: 'PAA Question: "Are running shoes for flat feet worth it?"',
    was: '',
    now: 'Answered directly with evidence and comparisons',
    detail:
      'This people-also-ask question appears in 60% of SERPs for the keyword. The answer should include a short ROI comparison between generic vs. specialized shoes with price data.',
    note: 'Format as a mini-table with 3 columns: shoe type, price range, benefit.',
    source: 'https://example.com/paa/flat-feet',
  },
  {
    status: 'FAIL',
    headline: 'SERP Analysis: Featured snippet not yet targeted',
    was: '',
    now: 'Need to restructure H2 "Best Running Shoes for Flat Feet 2025" as a listicle',
    detail:
      'The current outline presents this as a paragraph, but Google prefers numbered lists for "best of" queries. Restructuring to a ranked list with 5 products increases snippet chance from 12% to 55%.',
    note: 'Requires rewriting the section; allocate 400 words for list descriptions.',
    source: 'https://example.com/serp-features/flat-feet-shoes',
  },
];

// ============================================================
// RENDER FINDINGS
// ============================================================

function renderFindings(items) {
  // Determine max widths
  const keyLen = Math.max(...Object.values(STATUS).map((s) => s.label.length));
  const statusWidth = keyLen + 4; // glyph + space + label + space

  for (const item of items) {
    const st = STATUS[item.status] || STATUS.FAIL;
    const statusStr = pad(`${st.glyph} ${st.label}`, statusWidth);
    const colorFn = st.color;

    // Headline (bold colored)
    const headlineStr = colorFn(bold(item.headline));

    // Was/Now
    let wasNowStr = '';
    if (item.was || item.now) {
      const wasPart = item.was ? `${C.dim('was:')} ${item.was}` : '';
      const nowPart = item.now ? `${C.dim('now:')} ${item.now}` : '';
      wasNowStr = `  ${wasPart}${wasPart && nowPart ? ' → ' : ''}${nowPart}`;
    }

    // Detail (wrapped at 60)
    const detailStr = wrap(item.detail, 60)
      .split('\n')
      .map((l) => `    ${l}`)
      .join('\n');

    // Note
    let noteStr = '';
    if (item.note) {
      noteStr = `  ${C.dim('→')} ${item.note}`;
    }

    // Source
    let sourceStr = '';
    if (item.source) {
      sourceStr = `  ${C.dim('src:')} ${item.source}`;
    }

    out(`${statusStr}${headlineStr}`);
    if (wasNowStr) out(wasNowStr);
    out(detailStr);
    if (noteStr) out(noteStr);
    if (sourceStr) out(sourceStr);
    out(''); // blank line separator
  }
}

// ============================================================
// RENDER SUMMARY
// ============================================================

function renderSummary(items, htmlPath) {
  const counts = {};
  for (const item of items) {
    counts[item.status] = (counts[item.status] || 0) + 1;
  }

  const total = items.length;
  out(C.dim('─').repeat(50));
  out(bold('Summary:'));
  for (const key of statusKeys) {
    const st = STATUS[key];
    const count = counts[key] || 0;
    const colorFn = st.color;
    out(`  ${st.glyph} ${pad(st.label, 10)} ${colorFn(String(count))}`);
  }
  out(`  ${C.dim('total')}    ${String(total)} ${ITEM_NOUN}${total !== 1 ? 's' : ''}`);

  const note = SUMMARY_NOTE(items);
  if (note) out(`  ${note}`);

  if (htmlPath) {
    out(`\n${C.green('✓')} HTML report: ${htmlPath}`);
  } else {
    out(C.dim('\n(no HTML report written)'));
  }
}

// ============================================================
// BUILD HTML
// ============================================================

function buildHTML({ subject, body }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Content Brief: ${subject}</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 800px; margin: 2rem auto; padding: 0 1rem; color: #333; line-height: 1.6; }
  h1 { border-bottom: 2px solid #4a90d9; padding-bottom: 0.5rem; }
  .finding { margin: 1rem 0; padding: 0.75rem; border-left: 4px solid; background: #f8f9fa; }
  .finding.BRIEF { border-color: #4a90d9; }
  .finding.HEADING { border-color: #28a745; }
  .finding.ENTITY { border-color: #fd7e14; }
  .finding.QUESTION { border-color: #17a2b8; }
  .finding.FAIL { border-color: #dc3545; }
  .headline { font-weight: bold; font-size: 1.1rem; }
  .meta { color: #666; font-size: 0.9rem; margin: 0.25rem 0; }
  .detail { margin: 0.5rem 0; }
  .note { color: #888; font-style: italic; margin: 0.25rem 0; }
  .source { color: #4a90d9; font-size: 0.85rem; }
  .summary { margin-top: 2rem; padding: 1rem; background: #e9ecef; border-radius: 4px; }
</style>
</head>
<body>
<h1>Content Brief: ${subject}</h1>
${body}
</body>
</html>`;
}

// ============================================================
// RUN DEMO
// ============================================================

async function runDemo(writeHTML) {
  const subject = 'best running shoes for flat feet';
  line(`${C.teal('►')} Running demo for "${subject}"...`);
  await new Promise((r) => setTimeout(r, 100));
  line(`${C.green('✓')} Analyzed keyword and SERP`);
  await new Promise((r) => setTimeout(r, 100));
  line(`${C.green('✓')} Extracted outline, entities, and questions`);
  await new Promise((r) => setTimeout(r, 100));
  endline();

  renderFindings(DEMO);
  let htmlPath = null;
  if (writeHTML) {
    const bodyItems = DEMO.map(
      (item) =>
        `<div class="finding ${item.status}">
          <div class="headline">${item.headline}</div>
          ${item.was ? `<div class="meta">was: ${item.was}</div>` : ''}
          ${item.now ? `<div class="meta">now: ${item.now}</div>` : ''}
          <div class="detail">${item.detail}</div>
          ${item.note ? `<div class="note">→ ${item.note}</div>` : ''}
          ${item.source ? `<div class="source">Source: ${item.source}</div>` : ''}
        </div>`
    ).join('\n');
    const summaryBody = `<div class="summary"><strong>${DEMO.length} findings</strong></div>`;
    const html = buildHTML({ subject, body: bodyItems + summaryBody });
    const fs = require('fs');
    const path = './content-brief-generator-demo.html';
    fs.writeFileSync(path, html, 'utf-8');
    htmlPath = path;
  }
  renderSummary(DEMO, htmlPath);
}

// ============================================================
// MAIN RUN FUNCTION
// ============================================================

async function run(keyword, site, P) {
  // P is passed from the caller (search config etc.)
  const items = [];

  line(`${C.teal('►')} Processing keyword "${keyword}"${site ? ' for ' + site : ''}...`);

  // 1. Call ask() with the schema
  const schema = {
    keyword: '',
    intent: '',
    angle: '',
    target_words: 0,
    h2s: [{ h2: '', covers: '', h3s: [''] }],
    entities: [''],
    internal_links: [''],
    questions: [''],
    serp_notes: '',
  };

  const systemPrompt = `You are a content strategist generating a brief for keyword "${keyword}"${site ? ' on site ' + site : ''}.`;
  const userPrompt = `Analyze the keyword "${keyword}"${site ? ' for ' + site : ''}. Provide:
- keyword, intent (informational|commercial|transactional|navigational), angle
- target_words (recommended word count)
- h2s: full outline with each H2 describing what it covers, and its H3s
- entities: things the page must mention for authority
- internal_links: suggested internal link targets
- questions: question-form headings for answer engines
- serp_notes: any notable SERP features`;

  let analysisText;
  try {
    analysisText = await ask(P, {
      system: systemPrompt,
      prompt: userPrompt,
      schema,
      search: P.search,
      maxTokens: 10000,
    });
  } catch (err) {
    items.push({
      status: 'FAIL',
      headline: `API call failed for "${keyword}"`,
      was: '',
      now: err.message,
      detail: 'The content analysis could not be completed due to an API error.',
      note: 'Check your API key and network connection.',
      source: '',
    });
    renderFindings(items);
    renderSummary(items, null);
    return items;
  }

  let data;
  try {
    data = parseJSON(analysisText);
  } catch (err) {
    items.push({
      status: 'FAIL',
      headline: 'Could not parse analysis response as JSON',
      was: '',
      now: err.message,
      detail:
        'The model returned a response that could not be parsed as structured data.',
      note: 'Consider retrying with a more explicit schema prompt.',
      source: '',
    });
    renderFindings(items);
    renderSummary(items, null);
    return items;
  }

  // 2. Validate required fields
  if (!data.keyword || !data.intent || !data.angle || !data.target_words) {
    items.push({
      status: 'FAIL',
      headline: 'Missing required fields in analysis',
      was: '',
      now: `keyword: ${data.keyword || 'missing'}, intent: ${data.intent || 'missing'}`,
      detail:
        'The analysis response is missing one or more required fields (keyword, intent, angle, target_words).',
      note: 'Schema enforcement may need to be stricter.',
      source: '',
    });
    // Still try to process partial data
  }

  // 3. Calculate section word budgets
  let totalBudget = 0;
  const budgetItems = [];
  if (data.h2s && Array.isArray(data.h2s)) {
    for (let i = 0; i < data.h2s.length; i++) {
      const h2 = data.h2s[i];
      if (h2.h2) {
        // Estimate: 300 words per H2 + 150 per H3
        const h3Count = h2.h3s ? h2.h3s.length : 0;
        const words = 300 + h3Count * 150;
        totalBudget += words;
        budgetItems.push({ h2: h2.h2, words, h3Count });
      }
    }
  }

  if (totalBudget > 0 && data.target_words > 0) {
    const diff = Math.abs(totalBudget - data.target_words);
    const ratio = totalBudget / data.target_words;
    if (ratio < 0.8 || ratio > 1.2) {
      items.push({
        status: 'FAIL',
        headline: `Section budget mismatch: ${totalBudget} vs target ${data.target_words}`,
        was: `${data.target_words} target words`,
        now: `${totalBudget} estimated from outline`,
        detail: `The estimated word count from the outline (${totalBudget}) differs significantly from the target (${data.target_words}). Adjust outline or target.`,
        note: `Difference: ${diff} words (${Math.round((ratio - 1) * 100)}%)`,
        source: '',
      });
    }
  }

  // 4. Build items
  // BRIEF item
  items.push({
    status: 'BRIEF',
    headline: `Keyword: "${data.keyword || keyword}"`,
    was: '',
    now: `Intent: ${data.intent || 'unknown'}, Angle: "${data.angle || 'none'}", Target: ${data.target_words || '?'} words`,
    detail: `The keyword analysis shows ${data.intent || 'mixed'} intent. The recommended angle is "${data.angle || 'not specified'}" with a target of ${data.target_words || 'auto-calculated'} words.${data.serp_notes ? ' SERP notes: ' + data.serp_notes : ''}`,
    note: data.serp_notes || '',
    source: site || '',
  });

  // HEADING items per H2
  if (data.h2s && Array.isArray(data.h2s)) {
    for (const h2 of data.h2s) {
      if (!h2.h2) continue;
      const h3List = h2.h3s ? h2.h3s.join(', ') : '';
      items.push({
        status: 'HEADING',
        headline: `H2: "${h2.h2}"`,
        was: '',
        now: `Covers: ${h2.covers || 'general topic'}${h3List ? ' | H3s: ' + h3List : ''}`,
        detail: `This section should cover ${h2.covers || 'the specified topic'}.${h3List ? ` Subheadings: ${h3List}.` : ''} Estimated budget: ${budgetItems.find((b) => b.h2 === h2.h2)?.words || 'auto'} words.`,
        note: '',
        source: '',
      });
    }
  }

  // ENTITY items
  if (data.entities && Array.isArray(data.entities) && data.entities.length > 0) {
    const entityStr = data.entities.slice(0, 5).join(', ') + (data.entities.length > 5 ? ` (+${data.entities.length - 5} more)` : '');
    items.push({
      status: 'ENTITY',
      headline: `Key entities: ${entityStr}`,
      was: '',
      now: `${data.entities.length} entities identified`,
      detail: `The content must mention these entities for authority: ${data.entities.join(', ')}. Each entity should appear at least once in context.`,
      note: 'Missing entities reduce topical authority.',
      source: '',
    });
  }

  // QUESTION items
  if (data.questions && Array.isArray(data.questions) && data.questions.length > 0) {
    for (const q of data.questions.slice(0, 5)) {
      items.push({
        status: 'QUESTION',
        headline: `Question: "${q}"`,
        was: '',
        now: q,
        detail: `This question-form heading should be answered directly. Format as an FAQ or dedicated H2/H3. Target 150-250 words per answer.`,
        note: 'Addressing this improves answer engine visibility.',
        source: '',
      });
    }
  }

  // Internal links
  if (data.internal_links && Array.isArray(data.internal_links) && data.internal_links.length > 0) {
    items.push({
      status: 'HEADING', // reuse heading status for links
      headline: `Suggested internal links: ${data.internal_links.length} targets`,
      was: '',
      now: data.internal_links.join(', '),
      detail: `Integrate contextual links to these pages: ${data.internal_links.join(', ')}. Each link should add value for the reader.`,
      note: 'Internal links improve site structure and SEO.',
      source: '',
    });
  }

  // If we have budget items but no mismatch reported yet, add positive note
  if (totalBudget > 0 && data.target_words > 0) {
    const ratio = totalBudget / data.target_words;
    if (ratio >= 0.8 && ratio <= 1.2) {
      items.push({
        status: 'BRIEF',
        headline: `Word budget aligned: ${totalBudget} / ${data.target_words}`,
        was: '',
        now: `${totalBudget} estimated`,
        detail: `The section budgets sum to ${totalBudget} words, close to the target ${data.target_words}. No adjustment needed.`,
        note: '',
        source: '',
      });
    }
  }

  endline();
  return items;
}

// ============================================================
// ENTRY POINT
// ============================================================

async function main() {
  const args = process.argv.slice(2);

  if (args.includes('--help') || args.includes('-h')) {
    out(bold(PITCH));
    out('');
    out(bold('Usage:'));
    out(`  node content-brief.js ${C.teal('<keyword> [site]')}`);
    out(`  node content-brief.js ${C.teal('--demo')}`);
    out(`  node content-brief.js ${C.teal('--help')}`);
    out('');
    out('Arguments:');
    for (const [arg, desc] of USAGE) {
      out(`  ${C.teal(pad(arg, 20))} ${desc}`);
    }
    return;
  }

  if (args.includes('--demo')) {
    await runDemo(true);
    return;
  }

  let keyword = '';
  let site = '';
  const fs = require('fs');

  if (args.includes('--stdin') || args[0] === '-') {
    // Read from stdin
    const stdin = fs.readFileSync('/dev/stdin', 'utf-8').trim();
    keyword = stdin.split('\n')[0] || '';
    site = args[1] || '';
  } else if (args.length >= 1 && !args[0].startsWith('-')) {
    keyword = args[0];
    site = args[1] || '';
  }

  if (!keyword) {
    console.error(C.red('Error: No keyword provided. Use --help for usage.'));
    process.exit(1);
  }

  // Build search config (no live search in this implementation)
  const P = {
    search: false,
  };

  try {
    const items = await run(keyword, site, P);
    renderFindings(items);

    // Write HTML
    const subject = `${keyword}${site ? ' on ' + site : ''}`;
    const bodyItems = items
      .map(
        (item) =>
          `<div class="finding ${item.status}">
            <div class="headline">${item.headline}</div>
            ${item.was ? `<div class="meta">was: ${item.was}</div>` : ''}
            ${item.now ? `<div class="meta">now: ${item.now}</div>` : ''}
            <div class="detail">${item.detail}</div>
            ${item.note ? `<div class="note">→ ${item.note}</div>` : ''}
            ${item.source ? `<div class="source">Source: ${item.source}</div>` : ''}
          </div>`
      )
      .join('\n');
    const summaryBody = `<div class="summary"><strong>${items.length} findings</strong></div>`;
    const html = buildHTML({ subject, body: bodyItems + summaryBody });
    const htmlPath = `./content-brief-${keyword.replace(/[^a-z0-9]/gi, '-').toLowerCase()}.html`;
    fs.writeFileSync(htmlPath, html, 'utf-8');

    renderSummary(items, htmlPath);
  } catch (err) {
    console.error(C.red(`Fatal error: ${err.message}`));
    process.exit(1);
  }
}

// Run the program
main().catch((err) => {
  console.error(C.red(`Unhandled error: ${err.message}`));
  process.exit(1);
});
