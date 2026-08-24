#!/usr/bin/env node

// www.ammarimtiaz.com
// linkedin.com/in/ammarimtiaz
// github.com/ammar1mtiaz

// =============================================================================
// CONSTANTS
// =============================================================================

const PITCH = "Check and improve the heading structure of an HTML document for accessibility, SEO, and clarity.";

const USAGE = [
  ['<input>', 'read stdin or a file path as HTML, or a URL starting with http'],
  ['--demo', 'run with built-in demonstration data (no network)'],
  ['--help', 'show this help'],
];

const STATUS = {
  ONE_H1:         { glyph: '+', color: null, label: 'OK'       },
  SKIPPED:        { glyph: '-', color: null, label: 'Issue'    },
  EMPTY:         { glyph: '!', color: null, label: 'Issue'    },
  TOO_LONG:      { glyph: '-', color: null, label: 'Issue'    },
  DUPLICATE_TITLE:{ glyph: '!', color: null, label: 'Issue'    },
  QUESTION:      { glyph: '>', color: null, label: 'Rewrite'  },
  RATIO:         { glyph: '*', color: null, label: 'Ratio'    },
  FAIL:          { glyph: 'x', color: null, label: 'Error'    },
};

// Colorize STATUS labels at runtime
function colorizeStatus() {
  for (const [key, val] of Object.entries(STATUS)) {
    if (!val.color) {
      if (key === 'ONE_H1') val.color = C.green;
      else if (key === 'FAIL') val.color = C.red;
      else if (key === 'RATIO') val.color = C.teal;
      else if (key === 'QUESTION') val.color = C.amber;
      else val.color = C.amber; // issues
    }
  }
}

const ITEM_NOUN = 'finding';
const NOTE_LABEL = '-->';
const NO_SEARCH_NOTE = 'No web search is performed — only the provided or fetched document is analysed.';
const SUMMARY_NOTE = (items) => {
  const ok = items.filter(i => i.status === 'ONE_H1').length;
  const fix = items.filter(i => i.status !== 'ONE_H1' && i.status !== 'QUESTION' && i.status !== 'RATIO').length;
  const rew = items.filter(i => i.status === 'QUESTION').length;
  return `${ok} heading structure OK, ${fix} need attention, ${rew} proposed rewrites.`;
};

// =============================================================================
// HELPERS (all defined inline)
// =============================================================================

// --- Colours ---
const C = {
  green:  (s) => `\x1b[32m${s}\x1b[0m`,
  amber:  (s) => `\x1b[33m${s}\x1b[0m`,
  red:    (s) => `\x1b[31m${s}\x1b[0m`,
  teal:   (s) => `\x1b[36m${s}\x1b[0m`,
  dim:    (s) => `\x1b[2m${s}\x1b[0m`,
  text:   (s) => s,
};

// --- IO helpers ---
let _lastLineLen = 0;

function line(text) {
  // overwrite current line
  process.stdout.write('\r' + ' '.repeat(_lastLineLen) + '\r' + text);
  _lastLineLen = text.length;
}

function endline() {
  process.stdout.write('\n');
  _lastLineLen = 0;
}

function out(text) {
  console.log(text);
}

// --- Formatting helpers ---
function bold(text) { return `\x1b[1m${text}\x1b[22m`; }

function bar(i, total) {
  const w = 20;
  const pos = total > 0 ? Math.round((i + 1) / total * w) : 0;
  return `[${'#'.repeat(pos)}${'-'.repeat(w - pos)}]`;
}

function wrap(text, width) {
  if (!text) return '';
  const re = new RegExp(`.{1,${width}}(\\s|$)|.{1,${width}}`, 'g');
  return text.match(re).map(s => s.trim()).join('\n');
}

function clip(text, n) {
  if (!text) return '';
  return text.length > n ? text.slice(0, n - 1) + '…' : text;
}

function pad(text, n) {
  const s = String(text);
  return s + ' '.repeat(Math.max(0, n - s.length));
}

// --- JSON parsing with fallbacks ---
function parseJSON(text) {
  // First try standard parse
  try { return JSON.parse(text); } catch (_) {}
  // Try extracting from a fenced code block
  const blockMatch = text.match(/```(?:json)?\n([\s\S]*?)\n```/);
  if (blockMatch) {
    try { return JSON.parse(blockMatch[1]); } catch (_) {}
  }
  return null;
}
