#!/usr/bin/env node
// www.ammarimtiaz.com
// linkedin.com/in/ammarimtiaz
// github.com/ammar1mtiaz

// ============================================================
// CONSTANTS AND CONFIGURATION
// ============================================================
const PITCH = 'Examines HTML content and extracts structured data using AI, validating JSON-LD schemas against Schema.org.';
const USAGE = [
  ['<file>', 'read HTML from file path'],
  ['-', 'read HTML from stdin'],
  ['--demo', 'run with demo data (no network call)'],
  ['--help', 'show this usage information']
];
const STATUS = {
  VALID: { glyph: '+', color: 'green', label: 'Valid' },
  INVALID: { glyph: '!', color: 'red', label: 'Invalid' },
  MISSING: { glyph: '-', color: 'amber', label: 'Missing' },
  FAIL: { glyph: 'x', color: 'red', label: 'Failed' }
};
const ITEM_NOUN = 'finding';
const NOTE_LABEL = 'Action';
const NO_SEARCH_NOTE = 'No live web search is performed; the tool only analyzes provided HTML content.';
const SUMMARY_NOTE = (items) => {
  const valid = items.filter(i => i.status === 'VALID').length;
  const invalid = items.filter(i => i.status === 'INVALID').length;
  const missing = items.filter(i => i.status === 'MISSING').length;
  const failed = items.filter(i => i.status === 'FAIL').length;
  return `Found ${valid} valid, ${invalid} invalid, ${missing} missing, ${failed} failed schemas.`;
};

// ============================================================
// HELPER FUNCTIONS
// ============================================================

// ANSI color functions
const C = {
  green: (text) => `\x1b[32m${text}\x1b[0m`,
  amber: (text) => `\x1b[33m${text}\x1b[0m`,
  red: (text) => `\x1b[31m${text}\x1b[0m`,
  teal: (text) => `\x1b[36m${text}\x1b[0m`,
  dim: (text) => `\x1b[2m${text}\x1b[0m`,
  text: (text) => text
};

function bold(text) {
  return `\x1b[1m${text}\x1b[0m`;
}

function bar(i, total) {
  const width = 20;
  const filled = Math.round((i / total) * width);
  return '[' + '#'.repeat(filled) + '-'.repeat(width - filled) + ']';
}

function wrap(text, width) {
  const words = text.split(' ');
  const lines = [];
  let currentLine = '';
  for (const word of words) {
    if ((currentLine + word).length > width) {
      lines.push(currentLine.trim());
      currentLine = word + ' ';
    } else {
      currentLine += word + ' ';
    }
  }
  if (currentLine.trim()) lines.push(currentLine.trim());
  return lines.join('\n');
}

function clip(text, n) {
  if (text.length <= n) return text;
  return text.slice(0, n - 3) + '...';
}

function pad(text, n) {
  const str = String(text);
  return str + ' '.repeat(Math.max(0, n - str.length));
}

// Progress line functions
let currentLine = '';
function line(text) {
  currentLine = text;
  process.stdout.write('\r' + text + ' '.repeat(Math.max(0, process.stdout.columns - text.length)));
}
function endline() {
  if (currentLine) {
    process.stdout.write('\n');
    currentLine = '';
  }
}

function out(text) {
  console.log(text);
}

// JSON parsing with fallbacks
function parseJSON(text) {
  // First try direct parse
  try {
    return JSON.parse(text);
  } catch (e) {
    // Try to extract from fenced code block
    const match = text.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (match) {
      try {
        return JSON.parse(match[1].trim());
      } catch (e2) {
        // Fall through to brace scan
      }
    }
    // Try brace scan fallback
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start !== -1 && end !== -1 && end > start) {
      try {
        return JSON.parse(text.slice(start, end + 1));
      } catch (e3) {
        throw new Error('JSON parsing failed after all fallbacks');
      }
    }
    throw new Error('JSON parsing failed after all fallbacks');
  }
}

// HTTP request helper
function httpsRequest(url, options, body) {
  return new Promise((resolve, reject) => {
    const https = require('https');
    const urlObj = new URL(url);
    const req = https.request({
      hostname: urlObj.hostname,
      path: urlObj.pathname + urlObj.search,
      method: options.method || 'POST',
      headers: options.headers || {},
      timeout: 30000
    }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(data);
        } else {
          reject(new Error(`HTTP ${res.statusCode}: ${data}`));
        }
      });
    });
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Request timeout'));
    });
    if (body) req.write(body);
    req.end();
  });
}

// AI model call
async function ask(params, { system, prompt, schema, search, maxTokens = 8000 } = {}) {
  const apiKey = process.env.ANTHROPIC_API_KEY || process.env.OPENAI_API_KEY || process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error('No API key found in environment (ANTHROPIC_API_KEY, OPENAI_API_KEY, or GEMINI_API_KEY)');

  let provider, url, headers, body;
  const systemMsg = system || 'You are a JSON-LD schema extractor. Return only valid JSON matching the schema.';

  if (process.env.ANTHROPIC_API_KEY) {
    provider = 'Anthropic';
    url = 'https://api.anthropic.com/v1/messages';
    headers = {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01'
    };
    body = JSON.stringify({
      model: 'claude-3-haiku-20240307',
      max_tokens: maxTokens,
      system: systemMsg,
      messages: [{ role: 'user', content: prompt }]
    });
  } else if (process.env.OPENAI_API_KEY) {
    provider = 'OpenAI';
    url = 'https://api.openai.com/v1/chat/completions';
    headers = {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`
    };
    body = JSON.stringify({
      model: 'gpt-4o-mini',
      max_tokens: maxTokens,
      messages: [
        { role: 'system', content: systemMsg },
        { role: 'user', content: prompt }
      ]
    });
  } else {
    provider = 'Google';
    url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-pro:generateContent?key=${apiKey}`;
    headers = { 'Content-Type': 'application/json' };
    body = JSON.stringify({
      contents: [{
        parts: [{ text: systemMsg + '\n\n' + prompt }]
      }],
      generationConfig: { maxOutputTokens: maxTokens }
    });
  }

  line(`Calling ${provider} API...`);
  const response = await httpsRequest(url, { method: 'POST', headers }, body);
  let result;

  if (provider === 'Anthropic') {
    const data = JSON.parse(response);
    result = data.content[0].text;
  } else if (provider === 'OpenAI') {
    const data = JSON.parse(response);
    result = data.choices[0].message.content;
  } else {
    const data = JSON.parse(response);
    result = data.candidates[0].content.parts[0].text;
  }

  return result;
}

// Concurrent map with limit
async function mapLimit(items, limit, fn) {
  const results = [];
  const running = [];
  let index = 0;

  async function next() {
    if (index >= items.length) return;
    const i = index++;
    const result = await fn(items[i], i);
    results[i] = result;
    return result;
  }

  const workers = Array(Math.min(limit, items.length)).fill().map(async () => {
    while (index < items.length) {
      await next();
    }
  });

  await Promise.all(workers);
  return results;
}

// ============================================================
// RENDERING FUNCTIONS
// ============================================================

function renderFindings(items) {
  endline();
  out('\n' + bold('Findings:'));
  out('─'.repeat(process.stdout.columns || 80));
  
  for (const item of items) {
    const statusConfig = STATUS[item.status];
    const colorFn = C[statusConfig.color];
    const glyph = statusConfig.glyph;
    const label = pad(statusConfig.label, 8);
    
    out(`${colorFn(glyph)} ${colorFn(label)} ${bold(item.headline)}`);
    out(`  ${C.dim('Detail:')} ${item.detail}`);
    
    if (item.was) {
      out(`  ${C.dim('Before:')} ${item.was}`);
    }
    if (item.now) {
      out(`  ${C.dim('After:')} ${item.now}`);
    }
    if (item.note) {
      out(`  ${C.amber('→')} ${item.note}`);
    }
    if (item.source) {
      out(`  ${C.dim('Source:')} ${item.source}`);
    }
    out('');
  }
}

function renderSummary(items, htmlPath) {
  const counts = {};
  for (const status of Object.keys(STATUS)) {
    counts[status] = items.filter(i => i.status === status).length;
  }
  
  out('\n' + bold('Summary:'));
  out('─'.repeat(process.stdout.columns || 80));
  
  for (const [key, config] of Object.entries(STATUS)) {
    const colorFn = C[config.color];
    const glyph = config.glyph;
    const label = pad(config.label, 8);
    const count = counts[key] || 0;
    out(`${colorFn(glyph)} ${colorFn(label)} ${count} ${ITEM_NOUN}${count !== 1 ? 's' : ''}`);
  }
  
  const note = SUMMARY_NOTE(items);
  if (note) out(`\n  ${C.dim(note)}`);
  
  if (htmlPath) {
    out(`\n  ${C.green('✓')} HTML report written to ${C.teal(htmlPath)}`);
  }
  
  out(`  ${C.dim(NO_SEARCH_NOTE)}`);
}

function buildHTML({ subject, body }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Schema Markup Report: ${subject}</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 900px; margin: 2rem auto; padding: 0 1rem; color: #333; }
  h1 { color: #1a1a1a; border-bottom: 2px solid #e0e0e0; padding-bottom: 0.5rem; }
  h2 { color: #444; margin-top: 2rem; }
  .item { background: #f8f9fa; border-left: 4px solid #ddd; padding: 1rem; margin: 0.5rem 0; border-radius: 0 4px 4px 0; }
  .item.valid { border-left-color: #28a745; }
  .item.invalid { border-left-color: #dc3545; }
  .item.missing { border-left-color: #ffc107; }
  .item.failed { border-left-color: #6c757d; }
  .headline { font-weight: bold; font-size: 1.1rem; }
  .detail { margin: 0.5rem 0; color: #666; }
  .was-now { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; margin: 0.5rem 0; }
  .was-now div { background: #fff; padding: 0.5rem; border: 1px solid #e0e0e0; border-radius: 4px; }
  .label { font-size: 0.8rem; text-transform: uppercase; color: #999; }
  .note { background: #fff3cd; padding: 0.5rem; border-radius: 4px; margin: 0.5rem 0; }
  .source { font-size: 0.9rem; color: #999; }
  .summary { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 1rem; margin: 1rem 0; }
  .stat { text-align: center; padding: 1rem; background: #f8f9fa; border-radius: 8px; }
  .stat .count { font-size: 2rem; font-weight: bold; }
  .stat.valid { border: 2px solid #28a745; }
  .stat.invalid { border: 2px solid #dc3545; }
  .stat.missing { border: 2px solid #ffc107; }
  .stat.failed { border: 2px solid #6c757d; }
  .note-text { background: #e8f4f8; padding: 1rem; border-radius: 8px; margin: 1rem 0; }
</style>
</head>
<body>
<h1>Schema Markup Report</h1>
<p>${subject}</p>
${body}
</body>
</html>`;
}

// ============================================================
// DEMO DATA
// ============================================================
const DEMO = [
  {
    status: 'VALID',
    headline: 'Organization schema found at Acme Corp homepage',
    was: '',
    now: '{"@context":"https://schema.org","@type":"Organization","name":"Acme Corp","url":"https://acme.com","logo":"https://acme.com/logo.png"}',
    detail: 'Complete Organization schema with all required fields present. The schema includes name, URL, and logo properties as specified in Schema.org guidelines.',
    note: 'Consider adding sameAs links for social profiles to enhance discoverability.',
    source: 'https://acme.com'
  },
  {
    status: 'VALID',
    headline: 'Article schema detected on blog post about quantum computing',
    was: '',
    now: '{"@context":"https://schema.org","@type":"Article","headline":"Quantum Computing in 2024","datePublished":"2024-03-15","author":{"@type":"Person","name":"Dr. Sarah Chen"}}',
    detail: 'Article schema with headline, publication date, and author information. The author is properly marked up as a Person entity with a name property.',
    note: 'Adding image and articleBody properties would improve rich snippet quality.',
    source: 'https://blog.techcorp.com/quantum-computing-2024'
  },
  {
    status: 'INVALID',
    headline: 'Product schema with mismatched @context value',
    was: '{"@context":"http://example.com","@type":"Product","name":"Widget Pro"}',
    now: '',
    detail: 'The @context property uses "http://example.com" instead of the required "https://schema.org". This will cause search engines to ignore the schema entirely.',
    note: 'Update the @context value to "https://schema.org" to enable proper schema processing.',
    source: 'https://shop.example.com/widget-pro'
  },
  {
    status: 'MISSING',
    headline: 'LocalBusiness schema needs openingHours specification',
    was: '',
    now: '',
    detail: 'The page has a LocalBusiness schema but does not include the openingHours property. This field is required for local businesses to appear in Google\'s local pack and knowledge panel.',
    note: 'Add openingHours property with the business\'s regular operating hours to the schema markup.',
    source: 'https://downtowncafe.example.com'
  },
  {
    status: 'FAIL',
    headline: 'Could not parse HTML from corrupt file',
    was: '',
    now: '',
    detail: 'The input file "broken.html" contains malformed HTML that could not be parsed. The file appears to be truncated at byte 2048 with an unclosed <div> tag.',
    note: 'Ensure the HTML file is complete and well-formed before running the analysis.',
    source: 'broken.html:2048'
  },
  {
    status: 'VALID',
    headline: 'BreadcrumbList schema for nested navigation path',
    was: '',
    now: '{"@context":"https://schema.org","@type":"BreadcrumbList","itemListElement":[{"@type":"ListItem","position":1,"name":"Home","item":"https://example.com"},{"@type":"ListItem","position":2,"name":"Products","item":"https://example.com/products"},{"@type":"ListItem","position":3,"name":"Widgets","item":"https://example.com/products/widgets"}]}',
    detail: 'Complete BreadcrumbList schema with three ordered items. Each item has the correct position, name, and URL properties as required by Schema.org.',
    note: 'Ensure the breadcrumb trail matches the actual page navigation hierarchy.',
    source: 'https://example.com/products/widgets'
  }
];

async function runDemo(writeHTML) {
  endline();
  line('Running demo with sample data...');
  await new Promise(resolve => setTimeout(resolve, 500));
  line('Analyzing demo schemas...');
  await new Promise(resolve => setTimeout(resolve, 500));
  line('Validating JSON-LD structures...');
  await new Promise(resolve => setTimeout(resolve, 500));
  endline();
  
  // Validate demo items (they should be valid)
  for (const item of DEMO) {
    if (item.now) {
      try {
        const parsed = JSON.parse(item.now);
        if (parsed['@context'] !== 'https://schema.org') {
          item.status = 'INVALID';
        }
      } catch (e) {
        item.status = 'INVALID';
      }
    }
  }
  
  renderFindings(DEMO);
  
  if (writeHTML) {
    const htmlBody = DEMO.map(item => {
      const statusClass = item.status.toLowerCase();
      return `<div class="item ${statusClass}">
        <div class="headline">${item.headline}</div>
        <div class="detail">${item.detail}</div>
        ${item.was || item.now ? `<div class="was-now">
          ${item.was ? `<div><div class="label">Before</div>${item.was}</div>` : ''}
          ${item.now ? `<div><div class="label">After</div>${item.now}</div>` : ''}
        </div>` : ''}
        ${item.note ? `<div class="note">→ ${item.note}</div>` : ''}
        ${item.source ? `<div class="source">${item.source}</div>` : ''}
      </div>`;
    }).join('\n');
    
    const summaryStats = Object.entries(STATUS).map(([key, config]) => {
      const count = DEMO.filter(i => i.status === key).length;
      return `<div class="stat ${key.toLowerCase()}">
        <div class="count">${count}</div>
        <div>${config.label}</div>
      </div>`;
    }).join('\n');
    
    const fullBody = `
      <div class="summary">${summaryStats}</div>
      <h2>Detailed Findings</h2>
      ${htmlBody}
      <div class="note-text">${SUMMARY_NOTE(DEMO)}</div>
      <div class="note-text">${NO_SEARCH_NOTE}</div>
    `;
    
    const html = buildHTML({ subject: 'Demo Report', body: fullBody });
    require('fs').writeFileSync('./schema-markup-generator-demo.html', html);
    renderSummary(DEMO, './schema-markup-generator-demo.html');
  } else {
    renderSummary(DEMO, null);
  }
}

// ============================================================
// CORE LOGIC
// ============================================================

async function run(input, sourceName) {
  const items = [];
  const slug = sourceName.replace(/[^a-zA-Z0-9]/g, '-').toLowerCase() || 'input';
  
  line(`Analyzing ${sourceName}...`);
  
  // Determine page type from HTML content
  let pageType = 'WebSite';
  if (/<article[^>]*>.*?<time[^>]*>/is.test(input) || /itemprop="datePublished"/is.test(input)) {
    pageType = 'Article';
  } else if (/<address[^>]*>.*?opening\s*hours/is.test(input) || /openingHours/i.test(input)) {
    pageType = 'LocalBusiness';
  } else if (/itemprop="breadcrumb"/is.test(input) || /BreadcrumbList/i.test(input)) {
    pageType = 'BreadcrumbList';
  } else if (/itemscope[^>]*itemtype="[^"]*\/Product"/is.test(input)) {
    pageType = 'Product';
  } else if (/itemscope[^>]*itemtype="[^"]*\/Organization"/is.test(input)) {
    pageType = 'Organization';
  }
  
  line(`Detected page type: ${pageType}...`);
  
  try {
    const systemPrompt = `You are a JSON-LD schema extractor. Analyze the HTML and return a JSON object with a "blocks" array.
Each block should have: type (${pageType}), jsonld (complete JSON-LD object), fields_used (array of fields used), fields_missing (array of fields missing).
Only use values actually present in the HTML. Return valid JSON only.`;
    
    const prompt = `Analyze this HTML for ${pageType} schema.org markup:\n\n${input.substring(0, 30000)}`;
    
    const text = await ask(null, {
      system: systemPrompt,
      prompt,
      schema: { blocks: [{ type: pageType, jsonld: {}, fields_used: [], fields_missing: [] }] },
      maxTokens: 8000
    });
    
    const data = parseJSON(text);
    
    for (const block of data.blocks || []) {
      try {
        const jsonld = JSON.parse(typeof block.jsonld === 'string' ? block.jsonld : JSON.stringify(block.jsonld));
        
        // Validate
        const isValid = jsonld['@context'] === 'https://schema.org' && jsonld['@type'] === block.type;
        
        if (isValid) {
          const byteSize = Buffer.byteLength(JSON.stringify(jsonld));
          items.push({
            status: 'VALID',
            headline: `${block.type} schema found`,
            was: '',
            now: JSON.stringify(jsonld),
            detail: `Complete ${block.type} schema with fields: ${(block.fields_used || []).join(', ')}. ${(block.fields_missing || []).length > 0 ? `Missing: ${block.fields_missing.join(', ')}.` : 'All required fields present.'}`,
            note: (block.fields_missing || []).length > 0 ? `Consider adding: ${block.fields_missing.join(', ')}` : '',
            source: sourceName
          });
        } else {
          items.push({
            status: 'INVALID',
            headline: `Invalid ${block.type} schema`,
            was: '',
            now: '',
            detail: `The schema fails validation: @context is "${jsonld['@context']}" (expected "https://schema.org") and/or @type is "${jsonld['@type']}" (expected "${block.type}").`,
            note: 'Fix the @context and @type values to match Schema.org requirements.',
            source: sourceName
          });
        }
      } catch (e) {
        items.push({
          status: 'INVALID',
          headline: `Invalid JSON-LD in ${block.type} block`,
          was: '',
          now: '',
          detail: `The JSON-LD for ${block.type} could not be parsed: ${e.message}. The block data is malformed.`,
          note: 'Correct the JSON-LD syntax to ensure valid schema markup.',
          source: sourceName
        });
      }
    }
    
    // Check for missing required fields
    const requiredFields = {
      Article: ['headline', 'datePublished', 'author'],
      Organization: ['name', 'url'],
      LocalBusiness: ['name', 'address', 'openingHours'],
      Product: ['name', 'offers'],
      BreadcrumbList: ['itemListElement'],
      WebSite: ['name', 'url']
    };
    
    const required = requiredFields[pageType] || ['name'];
    const usedFields = new Set();
    for (const block of data.blocks || []) {
      for (const field of block.fields_used || []) {
        usedFields.add(field);
      }
    }
    
    for (const field of required) {
      if (!usedFields.has(field)) {
        items.push({
          status: 'MISSING',
          headline: `Required field "${field}" missing from ${pageType} schema`,
          was: '',
          now: '',
          detail: `The ${pageType} schema on this page does not include the required "${field}" property. Search engines may not fully understand the content without this field.`,
          note: `Add the "${field}" property to the ${pageType} schema markup on the page.`,
          source: sourceName
        });
      }
    }
    
  } catch (e) {
    items.push({
      status: 'FAIL',
      headline: `Analysis failed for ${sourceName}`,
      was: '',
      now: '',
      detail: `The schema extraction process failed: ${e.message}. This could be due to network issues, invalid HTML, or an API error.`,
      note: 'Review the input and try again. Ensure the HTML is valid and the API key is configured.',
      source: sourceName
    });
  }
  
  // Write JSON output
  const outputPath = `./${slug}-output.json`;
  require('fs').writeFileSync(outputPath, JSON.stringify(items, null, 2));
  line(`Wrote ${outputPath}...`);
  
  return items;
}

// ============================================================
// ENTRY POINT
// ============================================================

async function main() {
  const args = process.argv.slice(2);
  
  if (args.includes('--help') || args.length === 0) {
    out(bold(PITCH));
    out('\nUsage: node schema-markup-analyzer.js [options]');
    for (const [arg, desc] of USAGE) {
      out(`  ${pad(arg, 12)} ${desc}`);
    }
    return;
  }
  
  if (args.includes('--demo')) {
    const writeHTML = args.includes('--html');
    await runDemo(writeHTML);
    return;
  }
  
  // Read input
  let input, sourceName;
  const inputArg = args[0];
  
  if (inputArg === '-') {
    // Read from stdin
    sourceName = 'stdin';
    const chunks = [];
    for await (const chunk of process.stdin) {
      chunks.push(chunk);
    }
    input = Buffer.concat(chunks).toString('utf-8');
  } else {
    // Read from file
    sourceName = inputArg;
    try {
      input = require('fs').readFileSync(inputArg, 'utf-8');
    } catch (e) {
      out(C.red(`Error reading file: ${e.message}`));
      process.exit(1);
    }
  }
  
  if (!input || input.trim().length === 0) {
    out(C.red('Error: Empty input'));
    process.exit(1);
  }
  
  // Run analysis
  const items = await run(input, sourceName);
  
  // Render results
  renderFindings(items);
  
  // Generate HTML report
  const htmlBody = items.map(item => {
    const statusClass = item.status.toLowerCase();
    return `<div class="item ${statusClass}">
      <div class="headline">${item.headline}</div>
      <div class="detail">${item.detail}</div>
      ${item.was || item.now ? `<div class="was-now">
        ${item.was ? `<div><div class="label">Before</div>${item.was}</div>` : ''}
        ${item.now ? `<div><div class="label">After</div>${item.now}</div>` : ''}
      </div>` : ''}
      ${item.note ? `<div class="note">→ ${item.note}</div>` : ''}
      ${item.source ? `<div class="source">${item.source}</div>` : ''}
    </div>`;
  }).join('\n');
  
  const summaryStats = Object.entries(STATUS).map(([key, config]) => {
    const count = items.filter(i => i.status === key).length;
    return `<div class="stat ${key.toLowerCase()}">
      <div class="count">${count}</div>
      <div>${config.label}</div>
    </div>`;
  }).join('\n');
  
  const fullBody = `
    <div class="summary">${summaryStats}</div>
    <h2>Detailed Findings</h2>
    ${htmlBody}
    <div class="note-text">${SUMMARY_NOTE(items)}</div>
    <div class="note-text">${NO_SEARCH_NOTE}</div>
  `;
  
  const slug = sourceName.replace(/[^a-zA-Z0-9]/g, '-').toLowerCase() || 'report';
  const htmlPath = `./${slug}-report.html`;
  const html = buildHTML({ subject: `Schema Report: ${sourceName}`, body: fullBody });
  require('fs').writeFileSync(htmlPath, html);
  
  renderSummary(items, htmlPath);
}

main().catch(e => {
  out(C.red(`Fatal error: ${e.message}`));
  process.exit(1);
});
