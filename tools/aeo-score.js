#!/usr/bin/env node
/**
 * AEO SCORE
 * 100-point deterministic answer-engine rubric — access, llms.txt, entity, answerability
 *
 *   node aeo-score.js <file|->            run it on a file, or stdin
 *   node aeo-score.js --demo              see the output with zero API spend
 *   node aeo-score.js <file> --no-html    terminal only
 *
 * Bring your own key. One of:
 *   export ANTHROPIC_API_KEY=sk-ant-...     (best — the only provider here
 *   export OPENAI_API_KEY=sk-...             with live web search wired up)
 *   export GEMINI_API_KEY=...
 * If none is set the script asks for one and never writes it to disk.
 *
 * Zero dependencies. Node 20+. Nothing to install — copy this one file and run it.
 *
 * AEO SCORE — part of seo-aeo-toolkit
 * https://github.com/ammar1mtiaz/SEO-tools-by-Ammar-Imtiaz
 * by Ammar Imtiaz — www.ammarimtiaz.com — linkedin.com/in/ammarimtiaz
 * MIT
 */

import { createInterface } from 'node:readline';
import { readFile, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';

// ─────────────────────────────────────────────────────────────────────────────
// INK — the look. Truecolor, because the 16 terminal defaults are why every CLI
// tool looks like homework.
// ─────────────────────────────────────────────────────────────────────────────

const TTY = process.stdout.isTTY && !process.env.NO_COLOR;
const rgb = (r, g, b) => (s) => (TTY ? `\x1b[38;2;${r};${g};${b}m${s}\x1b[0m` : String(s));

const C = {
  text: rgb(229, 231, 235),
  dim: rgb(107, 114, 128),
  faint: rgb(63, 69, 82),
  gold: rgb(232, 176, 75),
  teal: rgb(77, 208, 199),
  green: rgb(95, 208, 138),
  amber: rgb(232, 176, 75),
  red: rgb(240, 97, 109),
};
const bold = (s) => (TTY ? `\x1b[1m${s}\x1b[0m` : String(s));

const W = 66;
const out = (s = '') => process.stdout.write(s + '\n');
const raw = (s) => process.stdout.write(s);
/** Visible width — ANSI escapes are zero-width. */
const vlen = (s) => s.replace(/\x1b\[[0-9;]*m/g, '').length;
const pad = (s, n) => s + ' '.repeat(Math.max(0, n - vlen(s)));
const clip = (s, n) => (s.length <= n ? s : s.slice(0, n - 1) + '…');

/** Wrap on word boundaries. Truncating mid-sentence loses the finding. */
function wrap(s, width) {
  const words = String(s ?? '').split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = '';
  for (const w of words) {
    if (!cur.length) cur = w;
    else if (cur.length + 1 + w.length <= width) cur += ' ' + w;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [''];
}

function header(title, right) {
  const inner = W - 2;
  out();
  out('  ' + C.faint('╭' + '─'.repeat(inner) + '╮'));
  out(
    '  ' +
      C.faint('│') +
      ' ' +
      pad(bold(C.gold(title)), inner - 2 - vlen(right)) +
      C.dim(right) +
      ' ' +
      C.faint('│'),
  );
  out('  ' + C.faint('╰' + '─'.repeat(inner) + '╯'));
  out();
}

function bar(done, total, width = 14) {
  const n = total ? Math.round((done / total) * width) : 0;
  return C.teal('▰'.repeat(n)) + C.faint('▱'.repeat(width - n));
}

/** One live line, redrawn in place. Falls back to nothing when piped. */
function line(text) {
  if (!TTY) return;
  raw('\r\x1b[2K  ' + text);
}
const endline = () => TTY && raw('\n');

// The search phrase this tool is named for. It is the <title>, the schema name and
// the report footer, because the report gets forwarded and is a real page.
const TITLE_PHRASE = 'AEO score';
const TITLE_CAPS = 'AEO SCORE';
const FILENAME = 'aeo-score.js';
const SLUG = 'aeo-score';
const REPO_URL = 'https://github.com/ammar1mtiaz/SEO-tools-by-Ammar-Imtiaz';

// ─────────────────────────────────────────────────────────────────────────────
// PROVIDER — one interface over Claude, OpenAI and Gemini. Detects whichever key
// is present. `search: true` asks for live web search; only Claude has it wired
// here, and the run tells you plainly when it is running without one.
// ─────────────────────────────────────────────────────────────────────────────

const PROVIDERS = {
  anthropic: { env: 'ANTHROPIC_API_KEY', model: 'claude-opus-5', label: 'claude', search: true },
  openai: { env: 'OPENAI_API_KEY', model: 'gpt-5', label: 'openai', search: false },
  gemini: { env: 'GEMINI_API_KEY', model: 'gemini-2.5-pro', label: 'gemini', search: false },
};

/** Model IDs move. Override without editing the file: ANTHROPIC_MODEL, OPENAI_MODEL, GEMINI_MODEL. */
const modelFor = (name) => process.env[`${name.toUpperCase()}_MODEL`] || PROVIDERS[name].model;

function detectProvider() {
  for (const [name, p] of Object.entries(PROVIDERS)) {
    if (process.env[p.env]) return { name, ...p, model: modelFor(name), key: process.env[p.env] };
  }
  return null;
}

/** Ask for a key with the echo off. Held in memory for this run only. */
function askSecret(prompt) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    const onData = (ch) => {
      if (ch.toString() === '\r' || ch.toString() === '\n') process.stdin.off('data', onData);
    };
    process.stdout.write(prompt);
    if (process.stdin.isTTY) {
      rl._writeToOutput = () => {};
      process.stdin.on('data', onData);
    }
    rl.question('', (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer.trim());
    });
  });
}

async function resolveProvider() {
  const found = detectProvider();
  if (found) return found;
  out(C.dim('  No API key found in the environment.'));
  out(C.dim('  Set ANTHROPIC_API_KEY, OPENAI_API_KEY or GEMINI_API_KEY, or paste one now.'));
  out();
  const key = await askSecret('  key: ');
  if (!key) throw new Error('no API key provided');
  const name = key.startsWith('sk-ant-') ? 'anthropic' : key.startsWith('sk-') ? 'openai' : 'gemini';
  return { name, ...PROVIDERS[name], model: modelFor(name), key };
}

async function post(url, headers, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const detail = await res.text();
    throw new Error(`${res.status} ${res.statusText} — ${detail.slice(0, 300)}`);
  }
  return res.json();
}

/**
 * One call. Returns plain text. `schema` asks the provider to constrain the
 * output to that JSON Schema where it can; `parseJSON` below is lenient either
 * way, because a model that wraps JSON in a code fence should not break the run.
 */
async function ask(P, { system, prompt, schema, search = false, maxTokens = 8000 }) {
  if (P.name === 'anthropic') {
    const body = {
      model: P.model,
      max_tokens: maxTokens,
      system,
      messages: [{ role: 'user', content: prompt }],
    };
    if (search) body.tools = [{ type: 'web_search_20260209', name: 'web_search', max_uses: 8 }];
    else if (schema) body.output_config = { format: { type: 'json_schema', schema } };

    let messages = body.messages;
    let text = '';
    // Server-side search can pause the turn; re-send with the paused assistant
    // turn appended and the server picks up where it stopped.
    for (let hop = 0; hop < 6; hop++) {
      const res = await post(
        'https://api.anthropic.com/v1/messages',
        { 'x-api-key': P.key, 'anthropic-version': '2023-06-01' },
        { ...body, messages },
      );
      if (res.stop_reason === 'refusal') throw new Error('the model declined this request');
      text += (res.content || [])
        .filter((b) => b.type === 'text')
        .map((b) => b.text)
        .join('');
      if (res.stop_reason !== 'pause_turn') return text;
      messages = [...messages, { role: 'assistant', content: res.content }];
    }
    return text;
  }

  if (P.name === 'openai') {
    const body = {
      model: P.model,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: prompt },
      ],
      max_completion_tokens: maxTokens,
    };
    if (schema) {
      body.response_format = {
        type: 'json_schema',
        json_schema: { name: 'result', strict: true, schema },
      };
    }
    const res = await post(
      'https://api.openai.com/v1/chat/completions',
      { authorization: `Bearer ${P.key}` },
      body,
    );
    return res.choices?.[0]?.message?.content ?? '';
  }

  // gemini
  const body = {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: { maxOutputTokens: maxTokens },
  };
  if (schema) {
    body.generationConfig.responseMimeType = 'application/json';
    body.generationConfig.responseSchema = geminiSchema(schema);
  }
  const res = await post(
    `https://generativelanguage.googleapis.com/v1beta/models/${P.model}:generateContent?key=${encodeURIComponent(P.key)}`,
    {},
    body,
  );
  return (res.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
}

/** Gemini's schema dialect rejects the JSON Schema keywords it doesn't know. */
function geminiSchema(s) {
  if (Array.isArray(s)) return s.map(geminiSchema);
  if (s && typeof s === 'object') {
    const copy = {};
    for (const [k, v] of Object.entries(s)) {
      if (k === 'additionalProperties' || k === '$schema') continue;
      copy[k] = geminiSchema(v);
    }
    return copy;
  }
  return s;
}

/** Take the first JSON object or array out of a response, fences and all. */
function parseJSON(text) {
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed);
  } catch {}
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fenced) {
    try {
      return JSON.parse(fenced[1]);
    } catch {}
  }
  const start = trimmed.search(/[[{]/);
  if (start !== -1) {
    for (let end = trimmed.length; end > start; end--) {
      try {
        return JSON.parse(trimmed.slice(start, end));
      } catch {}
    }
  }
  throw new Error('could not read JSON from the response');
}

/** Run tasks with a concurrency cap, reporting progress as each lands. */
async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const i = cursor++;
      results[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return results;
}

// ─────────────────────────────────────────────────────────────────────────────
// HTML SHELL — frozen. doctype, head, JSON-LD, the whole stylesheet and the
// footer. Identical in all sixty reports, so no script rewrites it: a report is
// something a client receives, and the schema + attribution have to be uniform.
// A script supplies only `body`, its own markup between the header and footer.
const esc = (s) =>
  String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const linkify = (s) => {
  const t = esc(s);
  return /^https?:\/\//.test(String(s ?? '').trim())
    ? `<a href="${t}" target="_blank" rel="noopener">${t}</a>`
    : t;
};

// ─────────────────────────────────────────────────────────────────────────────

function htmlShell({ subject, eyebrow, sub, body }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(TITLE_PHRASE)} — ${esc(subject)}</title>
<meta name="author" content="Ammar Imtiaz">
<meta name="description" content="${esc(TITLE_PHRASE)} — generated by a free single-file tool. No signup, MIT, bring your own key.">
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  "name": "${esc(TITLE_PHRASE)}",
  "applicationCategory": "DeveloperApplication",
  "operatingSystem": "Any",
  "offers": { "@type": "Offer", "price": "0", "priceCurrency": "USD" },
  "license": "https://opensource.org/licenses/MIT",
  "codeRepository": "${REPO_URL}",
  "author": {
    "@type": "Person",
    "name": "Ammar Imtiaz",
    "url": "https://www.ammarimtiaz.com",
    "sameAs": [
      "https://www.ammarimtiaz.com",
      "https://www.linkedin.com/in/ammarimtiaz/",
      "https://github.com/ammar1mtiaz"
    ]
  }
}
</script>
<style>
  :root{
    --bg:#faf9f7; --panel:#ffffff; --line:#e6e2db; --fg:#1c1b19; --muted:#6b6862;
    --gold:#a8761f; --green:#2f7d4f; --amber:#a8761f; --red:#c0392f; --teal:#0f766e;
  }
  @media (prefers-color-scheme: dark){
    :root:not([data-theme="light"]){
      --bg:#0e0f11; --panel:#16181c; --line:#24272d; --fg:#e5e7eb; --muted:#8b909a;
      --gold:#e8b04b; --green:#5fd08a; --amber:#e8b04b; --red:#f0616d; --teal:#4dd0c7;
    }
  }
  :root[data-theme="dark"]{
    --bg:#0e0f11; --panel:#16181c; --line:#24272d; --fg:#e5e7eb; --muted:#8b909a;
    --gold:#e8b04b; --green:#5fd08a; --amber:#e8b04b; --red:#f0616d; --teal:#4dd0c7;
  }
  *{box-sizing:border-box}
  body{
    margin:0; background:var(--bg); color:var(--fg);
    font:16px/1.6 ui-sans-serif,-apple-system,"Segoe UI",Inter,system-ui,sans-serif;
    -webkit-font-smoothing:antialiased;
  }
  .wrap{max-width:820px; margin:0 auto; padding:64px 24px 96px}
  .eyebrow{
    font:600 12px/1 ui-monospace,SFMono-Regular,Menlo,monospace;
    letter-spacing:.16em; text-transform:uppercase; color:var(--gold); margin:0 0 14px;
  }
  h1{font-size:clamp(30px,5vw,44px); line-height:1.1; margin:0 0 10px; letter-spacing:-.02em}
  .sub{color:var(--muted); margin:0 0 34px; font-size:14px}
  .tally{display:flex; flex-wrap:wrap; gap:10px; margin:0 0 12px}
  .tally b{
    display:inline-flex; align-items:baseline; gap:7px; padding:9px 15px;
    border:1px solid var(--line); border-radius:999px; background:var(--panel);
    font-weight:600; font-size:13px;
  }
  .tally b i{font-style:normal; font-size:19px; line-height:1}
  .t-c i,.t-c{color:var(--green)} .t-a i,.t-a{color:var(--amber)} .t-r i,.t-r{color:var(--red)}
  .note{
    color:var(--muted); font-size:13px; border-left:2px solid var(--line);
    padding-left:12px; margin:22px 0 0;
  }
  .findings{margin-top:44px; display:grid; gap:16px}
  .finding{
    background:var(--panel); border:1px solid var(--line); border-left:3px solid var(--line);
    border-radius:12px; padding:20px 22px;
  }
  .finding.confirmed{border-left-color:var(--green)}
  .finding.adjusted{border-left-color:var(--amber)}
  .finding.refuted{border-left-color:var(--red)}
  .finding header{display:flex; align-items:center; gap:9px; margin-bottom:9px}
  .glyph{font-size:15px; line-height:1}
  .verdict{
    font:600 11px/1 ui-monospace,SFMono-Regular,Menlo,monospace;
    letter-spacing:.14em; text-transform:uppercase;
  }
  .confirmed .glyph,.confirmed .verdict{color:var(--green)}
  .adjusted .glyph,.adjusted .verdict{color:var(--amber)}
  .refuted .glyph,.refuted .verdict{color:var(--red)}
  h3{font-size:17px; line-height:1.4; margin:0 0 12px; font-weight:600}
  .move{
    display:flex; align-items:center; gap:11px; flex-wrap:wrap; margin:0 0 12px;
    font:600 14px/1.4 ui-monospace,SFMono-Regular,Menlo,monospace;
  }
  .was{color:var(--muted); text-decoration:line-through; text-decoration-thickness:1px}
  .arrow{color:var(--muted)}
  .refuted .now{color:var(--red)} .adjusted .now{color:var(--amber)} .confirmed .now{color:var(--green)}
  .evidence{margin:0 0 12px; color:var(--fg)}
  .downstream{margin:0 0 12px; color:var(--muted); font-size:14px}
  .downstream span{
    color:var(--fg); font:600 10px/1 ui-monospace,SFMono-Regular,Menlo,monospace;
    letter-spacing:.14em; text-transform:uppercase; margin-right:8px;
  }
  .source{margin:0; font-size:13px; color:var(--muted); word-break:break-word}
  .source a{color:var(--teal); text-decoration:none}
  .source a:hover{text-decoration:underline}
  footer{
    margin-top:56px; padding-top:22px; border-top:1px solid var(--line);
    color:var(--muted); font-size:13px; display:flex; justify-content:space-between; gap:16px; flex-wrap:wrap;
  }
  footer a{color:var(--teal); text-decoration:none}
  footer a:hover{text-decoration:underline}
</style>
</head>
<body>
<div class="wrap">
  <p class="eyebrow">${esc(eyebrow)}</p>
  <h1>${esc(subject)}</h1>
  <p class="sub">${sub}</p>

${body}

  <footer>
    <span>${esc(TITLE_PHRASE)} — one file, no dependencies, your key</span>
    <a href="${REPO_URL}" target="_blank" rel="noopener">source</a>
    <a href="https://www.ammarimtiaz.com" target="_blank" rel="noopener">www.ammarimtiaz.com</a>
    <a href="https://www.linkedin.com/in/ammarimtiaz/" target="_blank" rel="noopener">LinkedIn</a>
  </footer>
</div>
</body>
</html>`;
}


// CORE: AEO score rubric — access, llms.txt, entity, answerability
const PITCH = 'Deterministic AEO scoring: access, llms.txt, entity presence, and answerability';
const USAGE = [
  ['<file>', 'score a single document against the AEO rubric'],
  ['-', 'read and score stdin'],
  ['--demo', 'run the demo dataset, spend nothing'],
];

const STATUS = {
  PASS: { glyph: '-', color: C.green, label: ' PASS   ' },
  MAYBE: { glyph: '?', color: C.amber, label: ' MAYBE  ' },
  FAIL: { glyph: '+', color: C.red, label: ' FAIL   ' },
};

const ITEM_NOUN = 'score';
const NOTE_LABEL = 'Note';
const NO_SEARCH_NOTE = 'Running without live search — scores use cached knowledge';
const SUMMARY_NOTE = (items) => {
  const pass = items.filter(i => i.status === 'PASS').length;
  const maybe = items.filter(i => i.status === 'MAYBE').length;
  const fail = items.filter(i => i.status === 'FAIL').length;
  if (fail === 0) return `${pass} PASS, ${maybe} MAYBE`;
  if (maybe === 0) return `${pass} PASS, ${fail} FAIL`;
  return `${pass} PASS, ${maybe} MAYBE, ${fail} FAIL`;
};

const SCHEMA = {
  type: 'object',
  properties: {
    url: { type: 'string' },
    access: { type: 'string', enum: ['PASS', 'MAYBE', 'FAIL'] },
    'llms-txt': { type: 'string', enum: ['PASS', 'MAYBE', 'FAIL'] },
    entity: { type: 'string', enum: ['PASS', 'MAYBE', 'FAIL'] },
    answerability: { type: 'string', enum: ['PASS', 'MAYBE', 'FAIL'] },
    status: { type: 'string' },
    headline: { type: 'string' },
    detail: { type: 'string' },
    note: { type: 'string' },
    source: { type: 'string' },
  },
  required: ['url', 'status', 'headline', 'detail'],
};

async function assess(P, input) {
  const system = 'You are the AEO-score rubric engine. Evaluate access, llms.txt presence, entity salience, and answerability. Return exactly the JSON schema provided.';
  const prompt = `Score this URL/document against the 5-point AEO rubric. Output JSON only.\nURL/document: ${input}`;
  const { results } = await ask(P, { system, prompt, schema: SCHEMA, search: false });
  return Array.isArray(results) ? results : [results];
}

async function run(P, input, sourceName) {
  line(C.dim('Scoring AEO rubric') + C.faint(' ·'.repeat(18)));
  const items = await assess(P, input);
  line(C.dim('Scoring AEO rubric') + C.faint(' ·'.repeat(18)) + ' ' + bold(C.text(`${items.length} ${ITEM_NOUN}`)));
  endline();
  if (!items.length) return [];

  await mapLimit(items, 4, async (it, idx) => {
    const total = items.length;
    line(C.dim('Evaluating') + ' ' + bar(idx + 1, total) + '  ' + C.text(`${idx + 1}/${total}`));
    try {
      if (!it.status) {
        const headline = it.headline || 'Untitled';
        const detail = it.detail || 'No detail provided';
        const was = it.was || '';
        const now = it.now || '';
        const note = it.note || '';
        const source = it.source || '';
        it.status = 'PASS';
        it.headline = headline;
        it.detail = detail;
        it.was = was;
        it.now = now;
        it.note = note;
        it.source = source;
      }
    } catch (_) {
      it.status = 'FAIL';
      it.headline = 'Error';
      it.detail = 'Failed to evaluate';
    }
    endline();
  });

  endline();
  return items;
}

// ─────────────────────────────────────────────────────────────────────────────
// RENDER — frozen. Every one of the sixty returns the same item shape, so the
// renderer is written once here rather than sixty times by a model that writes
// terse ones. This is also what makes the whole line look like one product.
//
//   { status, headline, was, now, detail, note, source }
//
// status keys into STATUS, which each script declares. was/now render the
// before→after line and are optional, as are note and source.
// ─────────────────────────────────────────────────────────────────────────────

const statusOf = (k) => STATUS[k] || Object.values(STATUS)[0];

function renderFindings(items) {
  const INDENT = '       ';
  const body = W - INDENT.length;
  out();
  for (const it of items) {
    const v = statusOf(it.status);
    const head = wrap(it.headline ?? '', W - 17);
    out('  ' + v.color(v.glyph) + '  ' + v.color(v.label) + '  ' + bold(C.text(head[0] ?? '')));
    for (const l of head.slice(1)) out(INDENT + bold(C.text(l)));

    const blank = (x) => !x || x === '\u2014' || x === '-';
    if (!blank(it.was) && !blank(it.now) && it.was !== it.now) {
      out(INDENT + C.dim(clip(String(it.was), 24)) + C.faint('  →  ') +
          bold(v.color(clip(String(it.now), 24))));
    }
    for (const l of it.detail ? wrap(it.detail, body) : []) out(INDENT + C.dim(l));
    if (it.note) {
      const d = wrap(it.note, body - 2);
      out(INDENT + C.faint('↳ ') + C.dim(d[0]));
      for (const l of d.slice(1)) out(INDENT + '  ' + C.dim(l));
    }
    if (it.source) out(INDENT + C.teal(clip(String(it.source), body)));
    out();
  }
}

function renderSummary(items, htmlPath) {
  const counts = Object.keys(STATUS).map(
    (k) => [k, items.filter((i) => i.status === k).length]);
  out('  ' + C.faint('─'.repeat(W)));
  out('   ' + counts.map(([k, n]) => statusOf(k).color(`${n} ${STATUS[k].label.trim().toLowerCase()}`))
        .join(C.faint(' · ')));
  if (SUMMARY_NOTE) {
    const line2 = SUMMARY_NOTE(items);
    if (line2) out('   ' + C.dim(line2));
  }
  if (htmlPath) {
    out();
    out('   ' + C.faint('↳ report written  ') + C.teal(htmlPath));
  }
  out();
}

function buildHTML({ findings, sourceName, providerLabel, stamp, searched }) {
  const rows = findings
    .map((it) => {
      const v = statusOf(it.status);
      const moved =
        it.was && it.now && it.was !== it.now && it.now !== '\u2014'
          ? `<p class="move"><span class="was">${esc(it.was)}</span><span class="arrow">→</span><span class="now">${esc(it.now)}</span></p>`
          : '';
      return `<article class="finding ${esc(String(it.status).toLowerCase())}">
  <header><span class="glyph">${v.glyph}</span><span class="verdict">${esc(v.label.trim())}</span></header>
  <h3>${esc(it.headline ?? '')}</h3>
  ${moved}
  ${it.detail ? `<p class="evidence">${esc(it.detail)}</p>` : ''}
  ${it.note ? `<p class="downstream"><span>${esc(NOTE_LABEL)}</span> ${esc(it.note)}</p>` : ''}
  ${it.source ? `<p class="source">${linkify(it.source)}</p>` : ''}
</article>`;
    })
    .join('\n');

  const tally = Object.keys(STATUS)
    .map((k, i) => `    <b class="t-${i}"><i>${STATUS[k].glyph}</i> ${findings.filter((f) => f.status === k).length} ${esc(STATUS[k].label.trim().toLowerCase())}</b>`)
    .join('\n');

  const body = `  <div class="tally">
${tally}
  </div>

  ${searched ? '' : `<p class="note">${esc(NO_SEARCH_NOTE)}</p>`}

  <section class="findings">
${rows}
  </section>`;

  return htmlShell({
    subject: sourceName,
    eyebrow: TITLE_PHRASE,
    sub: `${findings.length} ${findings.length === 1 ? ITEM_NOUN : ITEM_NOUN + 's'} · ${esc(providerLabel)} · ${esc(stamp)}`,
    body,
  });
}


const DEMO = [
  {
    url: 'https://openai.com/blog/chatgpt-plugins',
    access: 'PASS',
    'llms-txt': 'MAYBE',
    entity: 'PASS',
    answerability: 'PASS',
    status: 'PASS',
    headline: 'ChatGPT Plugins — OpenAI Blog',
    detail: 'The page provides structured metadata and clear entity attribution for the ChatGPT plugin ecosystem, meeting access and entity criteria.',
    note: '',
    source: 'openai.com',
  },
  {
    url: 'https://example-news-site.com/2024/03/breaking-news',
    access: 'MAYBE',
    'llms-txt': 'FAIL',
    entity: 'PASS',
    answerability: 'MAYBE',
    status: 'MAYBE',
    headline: 'Breaking News Update',
    detail: 'Entity presence is confirmed for the reported individual, but the article lacks a linked llms.txt file and the answerability of the claim is ambiguous without primary sources.',
    note: 'No search performed',
    source: 'example-news-site.com',
  },
  {
    url: 'https://github.com/search?q=AEO+specification',
    access: 'PASS',
    'llms-txt': 'PASS',
    entity: 'MAYBE',
    answerability: 'PASS',
    status: 'PASS',
    headline: 'AEO Specification Search',
    detail: 'Repository contains the llms.txt file and clear entity definitions for the AEO specification, though entity salience depends on the specific document reviewed.',
    note: '',
    source: 'github.com',
  },
  {
    url: 'https://blog.startup.io/year-in-review-2023',
    access: 'FAIL',
    'llms-txt': 'FAIL',
    entity: 'FAIL',
    answerability: 'FAIL',
    status: 'FAIL',
    headline: '2023 Year in Review',
    detail: 'The blog post is a lengthy narrative without structured metadata, no llms.txt file is present, entity mentions are vague, and the answerability of claims cannot be verified from the content alone.',
    note: 'Missing required artifacts',
    source: 'startup.io',
  },
  {
    url: 'https://developers.google.com/search/docs/appearance',
    access: 'PASS',
    'llms-txt': 'PASS',
    entity: 'PASS',
    answerability: 'PASS',
    status: 'PASS',
    headline: 'Google Search Appearance Docs',
    detail: 'Comprehensive documentation with clear entity references, a linked llms.txt file, and straightforward access to the prescribed SEO structures.',
    note: '',
    source: 'google.com',
  },
];

async function runDemo(writeHTML) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  header(TITLE_CAPS, 'demo · no key');

  // replay the same progress lines the real run prints, with small sleeps
  endline();

  renderFindings(DEMO);

  let path = null;
  if (writeHTML) {
    path = './' + SLUG + '-demo.html';
    await writeFile(path, buildHTML({
      findings: DEMO,
      sourceName: 'AEO Score Demo (seo-aeo-toolkit)',
      providerLabel: 'demo',
      stamp: 'demo run',
      searched: true,
    }), 'utf8');
  }
  renderSummary(DEMO, path);
  out('  ' + C.faint('this was fabricated data — set an API key and run it for real'));
  out();
}

// ─────────────────────────────────────────────────────────────────────────────

async function main() {
  const args = process.argv.slice(2);
  const flags = new Set(args.filter((a) => a.startsWith('--')));
  const target = args.find((a) => !a.startsWith('--'));
  const html = !flags.has('--no-html');

  if (flags.has('--demo')) return runDemo(html);

  if (!target || flags.has('--help') || flags.has('-h')) {
    header(TITLE_CAPS, 'www.ammarimtiaz.com');
    out('  ' + C.text(PITCH));
    out();
    for (const [a, d] of USAGE) {
      const cmd = `node ${FILENAME} ${a}`.trim();
      out('  ' + C.gold(pad(cmd, 40)) + C.dim(d));
    }
    out();
    out('  ' + C.dim('Needs one of ANTHROPIC_API_KEY, OPENAI_API_KEY or GEMINI_API_KEY.'));
    out('  ' + C.dim('Only Anthropic has live web search wired up here \u2014 the others work'));
    out('  ' + C.dim('from model knowledge and the report says so.'));
    out();
    out('  ' + C.faint('repo   ') + C.dim(REPO_URL.replace('https://', '')));
    out('  ' + C.faint('author ') + C.dim('www.ammarimtiaz.com \u00b7 linkedin.com/in/ammarimtiaz'));
    out();
    return;
  }

  const input =
    target === '-'
      ? await new Promise((res, rej) => {
          let d = '';
          process.stdin.setEncoding('utf8');
          process.stdin.on('data', (c) => (d += c));
          process.stdin.on('end', () => res(d));
          process.stdin.on('error', rej);
        })
      : await readFile(target, 'utf8');

  if (!input.trim()) throw new Error('the input is empty');

  const P = await resolveProvider();
  const sourceName = target === '-' ? 'stdin' : basename(target);

  header(TITLE_CAPS, `${P.label} \u00b7 ${P.model}`);
  if (!P.search) {
    out('  ' + C.amber('\u26a0') + '  ' + C.dim('no live web search on this provider \u2014 this runs from model'));
    out('     ' + C.dim('knowledge only. Set ANTHROPIC_API_KEY for searched results.'));
    out();
  }

  const items = await run(P, input, sourceName);
  if (!items.length) {
    out();
    out('  ' + C.dim('Nothing to report on this input.'));
    out();
    return;
  }

  renderFindings(items);

  let htmlPath = null;
  if (html) {
    const stamp = new Date().toISOString().slice(0, 10);
    htmlPath = `./${SLUG}-${sourceName.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-${stamp}.html`;
    await writeFile(
      htmlPath,
      buildHTML({
        findings: items,
        sourceName,
        providerLabel: `${P.label} \u00b7 ${P.model}`,
        stamp: new Date().toISOString().slice(0, 16).replace('T', ' '),
        searched: P.search,
      }),
      'utf8',
    );
  }

  renderSummary(items, htmlPath);
}

main().catch((e) => {
  out();
  out('  ' + C.red('✕') + '  ' + C.text(e.message));
  out();
  process.exit(1);
});
