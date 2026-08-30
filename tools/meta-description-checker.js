#!/usr/bin/env node
/*
 * www.ammarimtiaz.com
 * linkedin.com/in/ammarimtiaz
 * github.com/4mmar1mtiaz
 */

// Standalone Meta Description Checker
// Checks meta descriptions against Google's pixel width limits for desktop (920px) and mobile (680px)

const fs = require('fs');
const path = require('path');

// ANSI color codes
const C = {
  reset: '\x1b[0m',
  green: '\x1b[32m',
  amber: '\x1b[33m', 
  red: '\x1b[31m',
  blue: '\x1b[34m',
  dim: '\x1b[2m',
  bold: '\x1b[1m'
};

// Constants
const PITCH = "Checks meta descriptions against Google's pixel width limits for desktop and mobile";

const USAGE = [
  ['file.html', 'check a local HTML file'],
  ['https://example.com', 'fetch and check a live URL'],
  ['-', 'read stdin'],
  ['--demo', 'see the output, spend nothing']
];

const STATUS = {
  FITS: { glyph: '+', color: C.green, label: 'FITS' },
  TRUNCATED_MOBILE: { glyph: '!', color: C.amber, label: 'TRUNCATED MOBILE' },
  TRUNCATED: { glyph: 'x', color: C.red, label: 'TRUNCATED' },
  MISSING: { glyph: '-', color: C.red, label: 'MISSING' },
  DUPLICATE: { glyph: '=', color: C.amber, label: 'DUPLICATE' },
  FAIL: { glyph: '>', color: C.red, label: 'FAIL' }
};

const ITEM_NOUN = 'description';
const NOTE_LABEL = 'rewrite';
const NO_SEARCH_NOTE = 'No live search performed — results rely on the raw HTML source only.';

// Arial pixel width table for common characters (approximate)
const CHAR_WIDTHS = {
  'a': 7, 'b': 7, 'c': 7, 'd': 7, 'e': 7, 'f': 4, 'g': 7, 'h': 7, 'i': 3,
  'j': 3, 'k': 6, 'l': 3, 'm': 11, 'n': 7, 'o': 7, 'p': 7, 'q': 7, 'r': 4,
  's': 6, 't': 4, 'u': 7, 'v': 6, 'w': 10, 'x': 6, 'y': 6, 'z': 6,
  'A': 8, 'B': 8, 'C': 8, 'D': 8, 'E': 7, 'F': 6, 'G': 8, 'H': 8, 'I': 4,
  'J': 4, 'K': 7, 'L': 6, 'M': 10, 'N': 8, 'O': 8, 'P': 7, 'Q': 8, 'R': 7,
  'S': 7, 'T': 7, 'U': 8, 'V': 8, 'W': 11, 'X': 7, 'Y': 7, 'Z': 7,
  '0': 7, '1': 7, '2': 7, '3': 7, '4': 7, '5': 7, '6': 7, '7': 7, '8': 7, '9': 7,
  ' ': 3, '.': 3, ',': 3, '!': 3, '?': 6, "'": 3, '"': 5, '-': 4, '_': 5,
  ':': 3, ';': 3, '(': 5, ')': 5, '[': 4, ']': 4, '{': 5, '}': 5, '/': 5,
  '\\': 5, '@': 10, '#': 8, '$': 7, '%': 10, '^': 6, '&': 8, '*': 5, '+': 7,
  '=': 7, '<': 6, '>': 6, '|': 3, '~': 6, '`': 3
};

// Helper functions
function line(msg) {
  process.stdout.write(msg + '\n');
}

function endline() {
  process.stdout.write('\n');
}

function measurePixelWidth(text) {
  if (!text) return 0;
  let width = 0;
  for (const char of text) {
    width += CHAR_WIDTHS[char.toLowerCase()] || CHAR_WIDTHS[char] || 6;
  }
  return width;
}

function readFile(filepath) {
  return fs.readFileSync(filepath, 'utf8');
}

function writeFile(filepath, content) {
  fs.writeFileSync(filepath, content);
}

function renderFindings(items) {
  for (const item of items) {
    const status = item.status;
    const glyph = status.glyph;
    const color = status.color;
    const label = status.label;
    
    line(`${color}${glyph} [${label}]${C.reset} ${C.bold}${item.headline}${C.reset}`);
    line(`${C.dim}${item.detail}${C.reset}`);
    
    if (item.was) {
      line(`${C.dim}  Was: ${item.was.slice(0, 120)}${item.was.length > 120 ? '...' : ''}${C.reset}`);
    }
    if (item.now) {
      line(`${C.green}  Now: ${item.now.slice(0, 120)}${item.now.length > 120 ? '...' : ''}${C.reset}`);
    }
    
    line(`${C.blue}  ${NOTE_LABEL}: ${item.note}${C.reset}`);
    line();
  }
}

function renderSummary(items, htmlPath) {
  const count = items.length;
  const ok = items.filter(i => i.status === STATUS.FITS).length;
  const truncated = items.filter(i => i.status === STATUS.TRUNCATED || i.status === STATUS.TRUNCATED_MOBILE).length;
  const missing = items.filter(i => i.status === STATUS.MISSING).length;
  const duplicates = items.filter(i => i.status === STATUS.DUPLICATE).length;
  
  line(`${C.bold}Summary:${C.reset}`);
  if (count === 0) {
    line('  No results found to analyse.');
    return;
  }
  
  line(`  ${C.green}${ok}${C.reset}/${count} fit, ${truncated} truncated, ${missing} missing, ${duplicates} duplicate(s)`);
  
  if (htmlPath) {
    line(`${C.dim}  Full report saved to ${htmlPath}${C.reset}`);
  }
}

function buildHTML({ title, items, NoteLabel }) {
  let html = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${title}</title>
    <style>
        body { font-family: Arial, sans-serif; max-width: 800px; margin: 20px auto; padding: 0 20px; }
        h1 { color: #333; }
        .item { padding: 15px; margin: 10px 0; border-left: 5px solid #ddd; background: #f9f9f9; }
        .item.FITS { border-color: #4CAF50; }
        .item.TRUNCATED_MOBILE { border-color: #FF9800; }
        .item.TRUNCATED { border-color: #F44336; }
        .item.MISSING { border-color: #F44336; }
        .item.DUPLICATE { border-color: #FF9800; }
        .item.FAIL { border-color: #F44336; }
        .status { font-weight: bold; }
        .headline { font-size: 1.1em; margin: 5px 0; }
        .detail { color: #666; }
        .note { color: #2196F3; margin-top: 10px; }
        .was { color: #999; text-decoration: line-through; }
        .now { color: #4CAF50; }
        .source { color: #999; font-size: 0.9em; }
    </style>
</head>
<body>
    <h1>${title}</h1>
    <p>${PITCH}</p>
    <hr>`;

  for (const item of items) {
    const statusClass = Object.keys(STATUS).find(k => STATUS[k] === item.status) || 'FITS';
    html += `
    <div class="item ${statusClass}">
        <div class="source">Source: ${item.source || 'unknown'}</div>
        <div class="status">${item.status.label}</div>
        <div class="headline">${item.headline}</div>
        <div class="detail">${item.detail}</div>
        ${item.was ? `<div class="was">Was: ${item.was}</div>` : ''}
        ${item.now ? `<div class="now">Now: ${item.now}</div>` : ''}
        <div class="note">${NoteLabel}: ${item.note}</div>
    </div>`;
  }

  html += `
</body>
</html>`;
  
  return html;
}

// Demo data
const DEMO = [
  {
    status: STATUS.FITS,
    headline: 'Fits at 730px (95 chars)',
    detail: 'This description for the Acme Project Management homepage fits comfortably within both desktop (920px) and mobile (680px) limits.',
    was: '', 
    now: 'Welcome to Acme Project Management — our tools help teams coordinate tasks, track deadlines, and deliver projects 20% faster.',
    note: 'Perfect length, no action needed',
    source: 'https://acme-project-management.example/home'
  },
  {
    status: STATUS.TRUNCATED_MOBILE,
    headline: 'Truncated on mobile: 890px (112 chars)',
    detail: 'This description fits on desktop but exceeds the mobile limit by 210px. Mobile users see approximately the first 70 characters before the cutoff.',
    was: 'Discover all the powerful features of Acme Project Management — task dependencies, Gantt charts, collaborative whiteboards, time tracking, and 50+ integrations.',
    now: 'Discover all the powerful features of Acme Project Management — task dependencies, Gantt charts, collaborative whiteboards',
    note: 'Shorten to ~80 chars',
    source: 'https://acme-project-management.example/features'
  },
  {
    status: STATUS.TRUNCATED,
    headline: 'Too long at 1,240px (160 chars)',
    detail: 'This blog post description about remote work strategies severely exceeds both limits. Google will truncate this, cutting off the call-to-action.',
    was: 'Learn 7 proven strategies for managing remote teams effectively in 2024. This comprehensive guide covers communication tools, productivity metrics, and more.',
    now: 'Learn 7 proven strategies for managing remote teams effectively in 2024. This comprehensive guide covers communication tools',
    note: 'Cut down to ~72 chars',
    source: 'https://acme-project-management.example/blog/remote-work-strategies'
  },
  {
    status: STATUS.MISSING,
    headline: 'No meta description on pricing page',
    detail: 'The Pricing page has no meta description tag at all. Google will pull arbitrary text from the page for the search snippet.',
    was: '', now: '',
    note: 'Add meta description',
    source: 'https://acme-project-management.example/pricing'
  },
  {
    status: STATUS.DUPLICATE,
    headline: 'Duplicate description found on Contact and About pages',
    detail: 'The exact same description appears on both pages. This duplication tells Google that both pages have identical content.',
    was: 'Contact Acme Project Management for a free 30-minute consultation. Our team of certified product experts can answer your questions.',
    now: '',
    note: 'Write unique descriptions',
    source: 'https://acme-project-management.example/contact'
  }
];

// Main run function
async function run(input, sourceName) {
  line('Reading source...');
  let html = '';
  let source = sourceName || input;
  
  try {
    if (input.startsWith('http://') || input.startsWith('https://')) {
      const response = await fetch(input);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      html = await response.text();
    } else if (input === '-') {
      html = readFile('/dev/stdin', 'utf8');
    } else {
      html = readFile(input, 'utf8');
    }
  } catch (err) {
    endline();
    return [{
      status: STATUS.FAIL,
      headline: `Failed to read ${source || 'source'}: ${err.message}`,
      detail: `Could not access the source file or URL. The error was: ${err.message}`,
      was: '', now: '', note: '', source: source || ''
    }];
  }
  
  endline();
  
  // Extract meta descriptions
  const descriptions = [];
  const regex = /<meta[^>]+name=["']description["'][^>]*content=["']([^"']*)["']/gi;
  let match;
  while ((match = regex.exec(html)) !== null) {
    descriptions.push(match[1]);
  }
  
  if (descriptions.length === 0) {
    return [{
      status: STATUS.MISSING,
      headline: 'No meta description found',
      detail: `The page ${source || input} has no meta description in its HTML. Google will use the page text or other content for the search snippet.`,
      was: '', now: '', note: 'Add a meta description tag',
      source: source || ''
    }];
  }
  
  // Check for duplicates
  const seen = new Map();
  descriptions.forEach(desc => {
    seen.set(desc, (seen.get(desc) || 0) + 1);
  });
  
  const items = [];
  const uniqueDescriptions = [...new Set(descriptions)];
  
  for (let i = 0; i < uniqueDescriptions.length; i++) {
    const desc = uniqueDescriptions[i];
    const count = seen.get(desc);
    const pixelWidth = measurePixelWidth(desc);
    const charCount = desc.length;
    const sourceUrl = source || input;
    
    // Extract headline from title or first h1 if available
    const titleMatch = html.match(/<title[^>]*>([^<]*)<\/title>/i);
    const headline = titleMatch ? titleMatch[1].trim() : `Description ${i + 1}`;
    
    if (count > 1) {
      items.push({
        status: STATUS.DUPLICATE,
        headline: `Duplicate description (×${count})`,
        detail: `This same description appears ${count} times in the HTML. Duplicates dilute SEO impact and waste crawl budget.`,
        was: desc, now: '',
        note: 'Make each page unique',
        source: sourceUrl
      });
      continue;
    }
    
    if (pixelWidth > 920) {
      const overBy = pixelWidth - 920;
      const suggestedLength = Math.floor(charCount * (920 / pixelWidth));
      items.push({
        status: STATUS.TRUNCATED,
        headline: `Too long at ${pixelWidth}px (${charCount} chars)`,
        detail: `This description exceeds both the desktop limit (920px) by ${overBy}px and will be cut off by Google.`,
        was: desc,
        now: suggestedLength > 0 ? desc.slice(0, suggestedLength) + '...' : '',
        note: `Aim for ~${suggestedLength} chars`,
        source: sourceUrl
      });
    } else if (pixelWidth > 680) {
      const overBy = pixelWidth - 680;
      const suggestedLength = Math.floor(charCount * (680 / pixelWidth));
      items.push({
        status: STATUS.TRUNCATED_MOBILE,
        headline: `Truncated on mobile: ${pixelWidth}px (${charCount} chars)`,
        detail: `This description fits on desktop (≤920px) but exceeds the mobile limit (680px) by ${overBy}px.`,
        was: desc,
        now: suggestedLength > 0 ? desc.slice(0, suggestedLength) + '...' : '',
        note: `Shorten to ~${suggestedLength} chars`,
        source: sourceUrl
      });
    } else {
      items.push({
        status: STATUS.FITS,
        headline: `Fits at ${pixelWidth}px (${charCount} chars)`,
        detail: `This description fits within both desktop (920px) and mobile (680px) limits.`,
        was: '', now: desc,
        note: 'No changes needed',
        source: sourceUrl
      });
    }
  }
  
  return items;
}

// Demo runner
async function runDemo(writeHTML) {
  line('Running demo analysis...');
  line('Checking 5 descriptions...');
  line('Measuring pixel widths...');
  line('Complete.');
  endline();
  renderFindings(DEMO);
  
  if (writeHTML) {
    const htmlPath = './meta-description-checker-demo.html';
    const html = buildHTML({ title: 'Meta Description Checker Demo', items: DEMO, NoteLabel: NOTE_LABEL });
    writeFile(htmlPath, html);
    renderSummary(DEMO, htmlPath);
  } else {
    renderSummary(DEMO, null);
  }
}

// Main execution
async function main() {
  const args = process.argv.slice(2);
  
  if (args.length === 0) {
    line(`Usage: node ${path.basename(process.argv[1])} [options] [file|url]`);
    line();
    line('Options:');
    for (const [arg, desc] of USAGE) {
      line(`  ${arg.padEnd(30)} ${desc}`);
    }
    line();
    line(`Examples:`);
    line(`  node ${path.basename(process.argv[1])} index.html`);
    line(`  node ${path.basename(process.argv[1])} https://example.com`);
    line(`  node ${path.basename(process.argv[1])} --demo`);
    process.exit(0);
  }
  
  if (args[0] === '--demo') {
    const writeHTML = args.includes('--html');
    await runDemo(writeHTML);
    return;
  }
  
  const input = args[0];
  const sourceName = args[1] || input;
  const writeHTML = args.includes('--html');
  
  try {
    const items = await run(input, sourceName);
    renderFindings(items);
    
    if (writeHTML) {
      const htmlPath = `./meta-description-checker-${Date.now()}.html`;
      const html = buildHTML({ title: 'Meta Description Checker Results', items, NoteLabel: NOTE_LABEL });
      writeFile(htmlPath, html);
      renderSummary(items, htmlPath);
    } else {
      renderSummary(items, null);
    }
  } catch (err) {
    line(`Error: ${err.message}`);
    process.exit(1);
  }
}

// Run the script
if (require.main === module) {
  main().catch(err => {
    console.error('Fatal error:', err);
    process.exit(1);
  });
}
