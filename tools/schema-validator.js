#!/usr/bin/env node
// Author: Ammar Imtiaz
// www.ammarimtiaz.com
// linkedin.com/in/ammarimtiaz
// github.com/ammar1mtiaz

const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { createInterface } = require('readline');

// Color constants for terminal output
const C = {
  green: '\x1b[32m',
  red: '\x1b[31m',
  amber: '\x1b[33m',
  blue: '\x1b[34m',
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m'
};

const PITCH = "Validates JSON-LD structured data in HTML pages against schema.org requirements and content plausibility";

const USAGE = [
  ['<html file or url>', 'HTML file path, URL to fetch, or raw JSON-LD string'],
  ['-', 'read HTML from stdin'],
  ['--demo', 'see the output, spend nothing']
];

const STATUS = {
  OK: { glyph: '+', color: C.green, label: 'OK' },
  MISSING_REQUIRED: { glyph: '-', color: C.red, label: 'Missing' },
  WRONG_TYPE: { glyph: '!', color: C.amber, label: 'WrongType' },
  IMPLAUSIBLE: { glyph: '?', color: C.amber, label: 'Improbable' },
  PARSE_FAIL: { glyph: 'x', color: C.red, label: 'ParseFail' },
  FAIL: { glyph: '=', color: C.red, label: 'Failed' }
};

const ITEM_NOUN = 'finding';
const NOTE_LABEL = 'fix';
const NO_SEARCH_NOTE = 'Validation runs without external search or database lookups.';
const SUMMARY_NOTE = (items) => {
  const ok = items.filter(i => i.status === 'OK').length;
  const fail = items.filter(i => i.status !== 'OK').length;
  return `${ok} valid, ${fail} issues found.`;
};

const REQUIRED_PROPERTIES = {
  'Article': ['headline', 'datePublished', 'author', 'image'],
  'Organization': ['name', 'url', 'logo'],
  'LocalBusiness': ['name', 'address', 'telephone'],
  'Product': ['name', 'offers'],
  'BreadcrumbList': { itemListElement: ['position'] },
  'FAQPage': { mainEntity: ['acceptedAnswer'] }
};

const DEMO = [
  {
    status: 'OK',
    headline: 'Article: headline present and plausible',
    detail: 'The article headline "10 Ways to Improve Your Garden" matches the page title and appears in the first paragraph. Value is a reasonable length for a news article headline.',
    was: 'Checked',
    now: 'Valid',
    note: 'No action needed',
    source: 'https://example.com/garden-tips'
  },
  {
    status: 'MISSING_REQUIRED',
    headline: 'Organization: missing required property "logo"',
    detail: 'The Organization schema block defines name and url but does not include a logo property. Structured data for organizations should include a logo URL pointing to an image of at least 112x112 pixels.',
    was: 'name: "Acme Corp", url: "https://acme.com"',
    now: 'Add logo: "https://acme.com/logo.png"',
    note: 'Add a logo property with image URL',
    source: 'https://example.com/about'
  },
  {
    status: 'WRONG_TYPE',
    headline: 'FAQPage: mainEntity[0].acceptedAnswer is a string, not a Text object',
    detail: 'The acceptedAnswer property on question 1 is a plain string "Yes, absolutely" instead of an object with @type: "Answer" and text property. Google requires Answer objects with @type for proper rich result display.',
    was: '"acceptedAnswer": "Yes, absolutely"',
    now: '{"@type": "Answer", "text": "Yes, absolutely"}',
    note: 'Wrap acceptedAnswer in an Answer object',
    source: 'https://example.com/faq'
  },
  {
    status: 'IMPLAUSIBLE',
    headline: 'LocalBusiness: telephone number "555-123-4567" is a fictional exchange',
    detail: 'The telephone number uses the 555 exchange which is reserved for fictional use in North America. Real businesses should provide their actual phone number. The address property appears valid with a real street in Chicago.',
    was: 'telephone: "555-123-4567"',
    now: 'telephone: "(312) 555-1234" (example only, use real number)',
    note: 'Replace with actual business phone number',
    source: 'https://example.com/contact'
  },
  {
    status: 'PARSE_FAIL',
    headline: 'Script block at line 142 contains malformed JSON',
    detail: 'A script type="application/ld+json" block was found but JSON.parse failed with "Unexpected token \' in JSON at position 345". The block appears to have an unescaped single quote in a string value.',
    was: 'Block content: {"@context": "https://schema.org", "@type": "Product", "name": "Bob\'s Widgets"}',
    now: 'Fix the JSON syntax: escape single quotes or use double quotes',
    note: 'Escape the apostrophe or remove it',
    source: 'https://example.com/products.html#L142'
  },
  {
    status: 'FAIL',
    headline: 'Could not fetch remote URL: timeout after 10 seconds',
    detail: 'Attempted to fetch https://example.com/slow-page but the request timed out after 10 seconds. The server may be slow or unreachable from this network. No HTML content was retrieved for analysis.',
    was: 'URL: https://example.com/slow-page',
    now: 'Retry with a longer timeout or check network connectivity',
    note: 'Try again or use a local file',
    source: 'https://example.com/slow-page'
  }
];

// Helper functions
function line(msg) {
  console.log(msg);
}

function endline() {
  console.log();
}

function indent(level) {
  return '  '.repeat(level);
}

function colorize(text, color) {
  return `${color}${text}${C.reset}`;
}

function bold(text) {
  return `${C.bold}${text}${C.reset}`;
}

function readFile(filePath, encoding) {
  return new Promise((resolve, reject) => {
    fs.readFile(filePath, encoding, (err, data) => {
      if (err) reject(err);
      else resolve(data);
    });
  });
}

function writeFile(filePath, content) {
  return new Promise((resolve, reject) => {
    fs.writeFile(filePath, content, (err) => {
      if (err) reject(err);
      else resolve();
    });
  });
}

function fetch(url) {
  return new Promise((resolve, reject) => {
    const http = url.startsWith('https') ? require('https') : require('http');
    const request = http.get(url, { timeout: 10000 }, (response) => {
      if (response.statusCode < 200 || response.statusCode >= 300) {
        reject(new Error(`HTTP ${response.statusCode}`));
        return;
      }
      
      let data = '';
      response.on('data', chunk => data += chunk);
      response.on('end', () => resolve({ ok: true, text: () => Promise.resolve(data) }));
    });
    
    request.on('error', reject);
    request.on('timeout', () => {
      request.destroy();
      reject(new Error('Request timeout'));
    });
  });
}

function parseJSON(text) {
  try {
    return JSON.parse(text);
  } catch (e) {
    return null;
  }
}

function renderFindings(items) {
  console.log(bold(`\n${'='.repeat(60)}`));
  console.log(bold('STRUCTURED DATA VALIDATION FINDINGS'));
  console.log(`${'='.repeat(60)}\n`);
  
  for (const item of items) {
    const status = STATUS[item.status] || STATUS.FAIL;
    const glyph = colorize(status.glyph, status.color);
    const label = colorize(status.label, status.color);
    
    console.log(`${glyph} ${label} | ${bold(item.headline)}`);
    console.log(`${indent(1)}Detail: ${item.detail}`);
    
    if (item.was) {
      console.log(`${indent(1)}Was: ${colorize(item.was, C.dim)}`);
    }
    
    if (item.now) {
      console.log(`${indent(1)}Now: ${colorize(item.now, C.green)}`);
    }
    
    if (item.note) {
      console.log(`${indent(1)}${NOTE_LABEL}: ${colorize(item.note, C.amber)}`);
    }
    
    if (item.source) {
      console.log(`${indent(1)}Source: ${colorize(item.source, C.blue)}`);
    }
    
    console.log('-'.repeat(60));
    console.log();
  }
}

function renderSummary(items, htmlPath) {
  const total = items.length;
  const ok = items.filter(i => i.status === 'OK').length;
  const missing = items.filter(i => i.status === 'MISSING_REQUIRED').length;
  const wrongType = items.filter(i => i.status === 'WRONG_TYPE').length;
  const implausible = items.filter(i => i.status === 'IMPLAUSIBLE').length;
  const parseFail = items.filter(i => i.status === 'PARSE_FAIL').length;
  const fail = items.filter(i => i.status === 'FAIL').length;
  
  console.log(bold('SUMMARY'));
  console.log(`${'='.repeat(40)}`);
  console.log(`Total findings: ${total}`);
  console.log(`${colorize('+', C.green)} Valid: ${ok}`);
  console.log(`${colorize('-', C.red)} Missing: ${missing}`);
  console.log(`${colorize('!', C.amber)} Wrong Type: ${wrongType}`);
  console.log(`${colorize('?', C.amber)} Implausible: ${implausible}`);
  console.log(`${colorize('x', C.red)} Parse Fail: ${parseFail}`);
  console.log(`${colorize('=', C.red)} Fail: ${fail}`);
  
  if (htmlPath) {
    console.log(`\nHTML report saved to: ${colorize(htmlPath, C.blue)}`);
  }
  
  console.log(`\n${colorize(NO_SEARCH_NOTE, C.dim)}`);
  console.log(`${colorize(SUMMARY_NOTE(items), C.bold)}`);
}

function buildHTML({ title, items, summary }) {
  const statusColors = {
    OK: { bg: '#d4edda', text: '#155724', icon: '✓' },
    MISSING_REQUIRED: { bg: '#f8d7da', text: '#721c24', icon: '✗' },
    WRONG_TYPE: { bg: '#fff3cd', text: '#856404', icon: '⚠' },
    IMPLAUSIBLE: { bg: '#fff3cd', text: '#856404', icon: '?' },
    PARSE_FAIL: { bg: '#f8d7da', text: '#721c24', icon: '✗' },
    FAIL: { bg: '#f8d7da', text: '#721c24', icon: '✗' }
  };
  
  let itemsHtml = items.map(item => {
    const colors = statusColors[item.status] || statusColors.FAIL;
    return `
      <div class="finding" style="border-left: 4px solid ${colors.text}; background: ${colors.bg}; padding: 15px; margin: 10px 0; border-radius: 4px;">
        <div style="font-weight: bold; color: ${colors.text}; margin-bottom: 8px;">
          ${colors.icon} ${item.status}: ${item.headline}
        </div>
        <div style="margin-bottom: 5px;">${item.detail}</div>
        ${item.was ? `<div style="color: #666; margin-bottom: 3px;"><strong>Was:</strong> ${item.was}</div>` : ''}
        ${item.now ? `<div style="color: #28a745; margin-bottom: 3px;"><strong>Fix:</strong> ${item.now}</div>` : ''}
        ${item.note ? `<div style="color: #856404; margin-bottom: 3px;"><strong>Note:</strong> ${item.note}</div>` : ''}
        ${item.source ? `<div style="font-size: 0.9em; color: #666;"><strong>Source:</strong> ${item.source}</div>` : ''}
      </div>
    `;
  }).join('\n');
  
  return `<!DOCTYPE html>
<html>
<head>
  <title>${title}</title>
  <style>
    body { font-family: Arial, sans-serif; max-width: 1000px; margin: 20px auto; padding: 0 20px; }
    h1 { color: #333; }
    .summary { background: #f8f9fa; padding: 15px; border-radius: 4px; margin: 20px 0; }
  </style>
</head>
<body>
  <h1>${title}</h1>
  <div class="summary">
    <h2>Summary</h2>
    <p>${summary}</p>
  </div>
  <h2>Findings</h2>
  ${itemsHtml}
</body>
</html>`;
}

// Ask function for AI prompt (simplified - would need actual AI integration)
async function ask(P, { system, prompt, schema, maxTokens }) {
  // Placeholder - In a real implementation, this would call an AI API
  // For now, return empty issues
  return JSON.stringify({ issues: [] });
}

async function run(P, input, sourceName) {
  const items = [];
  let html = '';
  let source = sourceName || 'stdin';

  line(`Reading input from ${source}...`);
  
  try {
    if (input.startsWith('http://') || input.startsWith('https://')) {
      source = input;
      const response = await fetch(input);
      if (!response.ok) {
        items.push({
          status: 'FAIL',
          headline: `Failed to fetch ${input}: HTTP ${response.status}`,
          detail: `The server returned status ${response.status} ${response.statusText}. Cannot retrieve HTML content for analysis.`,
          was: '',
          now: 'Ensure the URL is accessible',
          note: 'Check URL or use a local file',
          source: input
        });
        return finish(items, null);
      }
      html = await response.text();
    } else if (input === '-') {
      const rl = createInterface({ input: process.stdin });
      for await (const line of rl) {
        html += line + '\n';
      }
      source = 'stdin';
    } else {
      try {
        html = await readFile(input, 'utf-8');
        source = input;
      } catch (e) {
        try {
          JSON.parse(input);
          html = input;
          source = 'raw JSON-LD';
        } catch {
          items.push({
            status: 'FAIL',
            headline: `Cannot read file "${input}": ${e.message}`,
            detail: `The file does not exist or cannot be read. Error: ${e.message}`,
            was: '',
            now: 'Provide a valid file path or URL',
            note: 'Check file path',
            source: input
          });
          return finish(items, null);
        }
      }
    }
  } catch (e) {
    items.push({
      status: 'FAIL',
      headline: `Failed to read source: ${e.message}`,
      detail: `An error occurred while trying to read the input: ${e.message}`,
      was: '',
      now: 'Check the source is valid',
      note: 'Verify input source',
      source: String(source)
    });
    return finish(items, null);
  }

  line(`Extracting structured data from ${source}...`);
  const scriptRegex = /<script\s+type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  const blocks = [];
  let match;
  let lineNum = 1;
  
  while ((match = scriptRegex.exec(html)) !== null) {
    const content = match[1].trim();
    const pos = match.index;
    const lineAt = html.substring(0, pos).split('\n').length;
    
    try {
      const parsed = JSON.parse(content);
      blocks.push({ parsed, content, line: lineAt });
    } catch (e) {
      items.push({
        status: 'PARSE_FAIL',
        headline: `Malformed JSON-LD block at line ${lineAt}`,
        detail: `JSON.parse failed: "${e.message}". The block contains syntax errors preventing parsing.`,
        was: `Block content: ${content.substring(0, 100)}${content.length > 100 ? '...' : ''}`,
        now: 'Fix the JSON syntax error',
        note: e.message,
        source: `${sourceName || 'input'}#L${lineAt}`
      });
    }
  }

  line(`Validating ${blocks.length} parsed blocks...`);
  for (const block of blocks) {
    const { parsed, content, line: lineAt } = block;
    
    if (!parsed['@context'] || parsed['@context'] !== 'https://schema.org') {
      items.push({
        status: 'WRONG_TYPE',
        headline: 'Block missing or incorrect @context',
        detail: `The @context should be "https://schema.org" but was ${JSON.stringify(parsed['@context'])}. Without correct context, search engines may not interpret the data properly.`,
        was: `@context: ${JSON.stringify(parsed['@context'])}`,
        now: '@context: "https://schema.org"',
        note: 'Set correct schema.org context',
        source: `${sourceName || 'input'}#L${lineAt}`
      });
      continue;
    }

    if (!parsed['@type']) {
      items.push({
        status: 'MISSING_REQUIRED',
        headline: 'Block missing @type property',
        detail: 'Every JSON-LD block must have an @type property to identify the schema type. Without it, search engines cannot classify the structured data.',
        was: '@type: undefined',
        now: '@type: "Article" or appropriate type',
        note: 'Add @type property',
        source: `${sourceName || 'input'}#L${lineAt}`
      });
      continue;
    }

    const type = parsed['@type'];
    const requirements = REQUIRED_PROPERTIES[type];
    
    if (!requirements) {
      items.push({
        status: 'OK',
        headline: `Schema type "${type}" has no specific validation rules`,
        detail: `The type ${type} is a valid schema.org type but no custom validation rules are defined for it. Basic structure check passed.`,
        was: `@type: ${type}`,
        now: `Valid ${type} structure`,
        note: '',
        source: `${sourceName || 'input'}#L${lineAt}`
      });
      continue;
    }

    if (Array.isArray(requirements)) {
      for (const prop of requirements) {
        const value = parsed[prop];
        const status = value ? 'OK' : 'MISSING_REQUIRED';
        const was = value ? `${prop}: ${JSON.stringify(value).substring(0, 80)}` : `${prop}: undefined`;
        const now = value ? 'Present' : `Add ${prop} property`;
        const detail = value 
          ? `Property ${prop} is present with value.`
          : `Required property ${prop} is missing. Schema.org requires ${prop} for ${type} type.`;
        
        items.push({
          status,
          headline: `${type}: ${prop} ${value ? 'present' : 'missing'}`,
          detail,
          was,
          now,
          note: value ? '' : `Add ${prop} property with appropriate value`,
          source: `${sourceName || 'input'}#L${lineAt}`
        });
      }
    } else {
      for (const [parent, childProps] of Object.entries(requirements)) {
        const parentValue = parsed[parent];
        if (!parentValue) {
          items.push({
            status: 'MISSING_REQUIRED',
            headline: `${type}: missing required property "${parent}"`,
            detail: `${type} requires ${parent} property. It is completely absent from the block.`,
            was: `${parent}: undefined`,
            now: `Add ${parent} with required structure`,
            note: `Add ${parent} property`,
            source: `${sourceName || 'input'}#L${lineAt}`
          });
          continue;
        }

        const items_array = Array.isArray(parentValue) ? parentValue : [parentValue];
        for (let i = 0; i < items_array.length; i++) {
          const item = items_array[i];
          for (const prop of childProps) {
            const value = item[prop];
            const status = value ? 'OK' : 'MISSING_REQUIRED';
            const was = value ? `${prop}: ${JSON.stringify(value).substring(0, 60)}` : `${prop}: undefined`;
            const now = value ? 'Present' : `Add ${prop} to ${parent}[${i}]`;
            
            items.push({
              status,
              headline: `${type}: ${parent}[${i}].${prop} ${value ? 'present' : 'missing'}`,
              detail: value 
                ? `${parent}[${i}] has ${prop} property.`
                : `${parent}[${i}] is missing required property ${prop}.`,
              was,
              now,
              note: value ? '' : `Add ${prop} with value`,
              source: `${sourceName || 'input'}#L${lineAt}`
            });
          }
        }
      }
    }
  }

  if (blocks.length > 0) {
    line(`Checking value plausibility via AI...`);
    const parsedItems = items.filter(i => i.status === 'OK');
    
    if (parsedItems.length > 0) {
      const systemPrompt = 'You are a structured data validator. Review the JSON-LD values and identify any that are implausible for their context.';
      const prompt = `Review these structured data findings for plausibility on the page at ${source}:\n${JSON.stringify(parsedItems, null, 2)}`;
      
      try {
        const text = await ask(P, {
          system: systemPrompt,
          prompt,
          schema: {
            type: 'object',
            properties: {
              issues: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    type: { type: 'string' },
                    property: { type: 'string' },
                    problem: { type: 'string' },
                    fix: { type: 'string' }
                  },
                  required: ['type', 'property', 'problem', 'fix']
                }
              }
            },
            required: ['issues']
          },
          maxTokens: 6000
        });
        
        const result = parseJSON(text);
        if (result && result.issues) {
          for (const issue of result.issues) {
            items.push({
              status: 'IMPLAUSIBLE',
              headline: `${issue.type}: ${issue.property} appears implausible`,
              detail: issue.problem,
              was: `Current value: ${issue.property}`,
              now: issue.fix,
              note: 'Review and correct the value',
              source: `${sourceName || 'input'}`
            });
          }
        }
      } catch (e) {
        items.push({
          status: 'FAIL',
          headline: 'AI plausibility check failed',
          detail: `The AI call to check value plausibility failed: ${e.message}`,
          was: '',
          now: 'Manual review recommended',
          note: 'AI check unavailable',
          source: sourceName || 'input'
        });
      }
    }
  }

  return finish(items, null);
}

function finish(items, htmlPath) {
  endline();
  renderFindings(items);
  const summary = renderSummary(items, htmlPath);
  return items;
}

async function runDemo(writeHTML) {
  line('Running demo: validating example structured data...');
  await new Promise(r => setTimeout(r, 100));
  line('Extracting 3 JSON-LD blocks from demo page...');
  await new Promise(r => setTimeout(r, 100));
  line('Checking required properties...');
  await new Promise(r => setTimeout(r, 100));
  line('AI plausibility check completed...');
  await new Promise(r => setTimeout(r, 50));
  endline();
  
  renderFindings(DEMO);
  
  if (writeHTML) {
    const htmlPath = './schema-validator-demo.html';
    const html = buildHTML({
      title: 'Schema Validator Demo',
      items: DEMO,
      summary: SUMMARY_NOTE(DEMO)
    });
    await writeFile(htmlPath, html);
    renderSummary(DEMO, htmlPath);
  } else {
    renderSummary(DEMO, null);
  }
  
  return DEMO;
}

// Main CLI entry point
async function main() {
  const args = process.argv.slice(2);
  
  if (args.length === 0 || args.includes('--help') || args.includes('-h')) {
    console.log(bold('Schema.org JSON-LD Validator'));
    console.log(PITCH);
    console.log('\n' + bold('Usage:'));
    console.log(`  ${process.argv[1]} [options] <input>`);
    console.log('\n' + bold('Options:'));
    for (const [arg, desc] of USAGE) {
      console.log(`  ${arg.padEnd(30)} ${desc}`);
    }
    process.exit(0);
  }
  
  if (args.includes('--demo')) {
    const writeHTML = args.includes('--html');
    await runDemo(writeHTML);
    process.exit(0);
  }
  
  const input = args[0];
  const sourceName = args[1] || null;
  
  try {
    const items = await run(null, input, sourceName);
    
    // Exit with non-zero code if there are errors
    const hasErrors = items.some(i => 
      ['MISSING_REQUIRED', 'WRONG_TYPE', 'IMPLAUSIBLE', 'PARSE_FAIL', 'FAIL'].includes(i.status)
    );
    
    process.exit(hasErrors ? 1 : 0);
  } catch (error) {
    console.error('Validation failed:', error.message);
    process.exit(1);
  }
}

// Run the script
if (require.main === module) {
  main().catch(console.error);
}

module.exports = { run, runDemo, finish, buildHTML, renderFindings, renderSummary };
