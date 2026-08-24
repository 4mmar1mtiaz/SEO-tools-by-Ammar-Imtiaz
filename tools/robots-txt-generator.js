#!/usr/bin/env node
/*
 * www.ammarimtiaz.com
 * linkedin.com/in/ammarimtiaz
 * github.com/ammar1mtiaz
 */

// robots.txt AI Crawler Generator - Standalone Script
// Usage: node robots-generator.js [url] [description]

const fs = require('fs');
const path = require('path');

// ANSI color codes for terminal output
const C = {
  green: '\x1b[32m',
  teal: '\x1b[36m',
  amber: '\x1b[33m',
  red: '\x1b[31m',
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m'
};

const STATUS = {
  RULE: { glyph: '+', color: C.green, label: 'Rule' },
  AI_BOT: { glyph: '>', color: C.teal, label: 'Bot' },
  CONFLICT: { glyph: '!', color: C.amber, label: 'Conflict' },
  FAIL: { glyph: 'x', color: C.red, label: 'Failed' }
};

const AI_CRAWLERS = [
  { name: 'GPTBot', note: 'OpenAI web crawler for GPT training' },
  { name: 'ChatGPT-User', note: 'OpenAI crawler for ChatGPT user interactions' },
  { name: 'OAI-SearchBot', note: 'OpenAI search indexing bot' },
  { name: 'ClaudeBot', note: 'Anthropic web crawler for Claude training' },
  { name: 'Claude-User', note: 'Anthropic crawler for Claude user interactions' },
  { name: 'Claude-SearchBot', note: 'Anthropic search indexing bot' },
  { name: 'PerplexityBot', note: 'Perplexity AI web crawler' },
  { name: 'Perplexity-User', note: 'Perplexity AI user interaction crawler' },
  { name: 'Google-Extended', note: 'Google AI training crawler (Gemini)' },
  { name: 'Applebot-Extended', note: 'Apple AI training crawler' },
  { name: 'Bytespider', note: 'ByteDance AI crawler (Doubao/Coze)' },
  { name: 'CCBot', note: 'Common Crawl bot for AI training' },
  { name: 'meta-externalagent', note: 'Meta AI crawler (Llama training)' },
  { name: 'Amazonbot', note: 'Amazon AI crawler (Alexa/AGI training)' }
];

const DEMO = [
  {
    status: 'RULE',
    headline: 'Disallow /private/ for GPTBot',
    detail: 'The /private/ directory contains sensitive internal documents that should not be used for AI training. GPTBot is blocked from accessing this path to prevent data leakage into OpenAI models.',
    was: 'Allow: /private/',
    now: 'Disallow: /private/',
    note: 'OpenAI cannot crawl this directory for training data',
    source: 'https://example.com/robots.txt'
  },
  {
    status: 'AI_BOT',
    headline: 'ClaudeBot allowed to crawl /public/',
    detail: 'The /public/ directory contains documentation and blog posts that are intentionally shared for AI training. ClaudeBot is permitted to access this content for improving Claude models.',
    was: 'Disallow: /public/',
    now: 'Allow: /public/',
    note: 'Anthropic can use this content for model training',
    source: 'https://example.com/robots.txt'
  },
  {
    status: 'CONFLICT',
    headline: 'Conflicting rules for PerplexityBot on /api/',
    detail: 'The generated rules contain both Allow and Disallow for PerplexityBot on the /api/ path. The Allow directive was set first, so the Disallow is ignored by compliant crawlers, but this may confuse some bots.',
    was: 'Allow: /api/',
    now: 'Disallow: /api/',
    note: 'Disallow ignored due to prior Allow directive',
    source: 'https://example.com/robots.txt line 12'
  },
  {
    status: 'FAIL',
    headline: 'Could not fetch existing robots.txt from example.com',
    detail: 'HTTP request to https://example.com/robots.txt failed with status 503. The server is temporarily unavailable. The generated file will be a fresh robots.txt without merging existing rules.',
    was: '',
    now: 'Generated fresh robots.txt',
    note: 'Existing rules not preserved; review manually',
    source: 'https://example.com/robots.txt'
  },
  {
    status: 'RULE',
    headline: 'Default * block set to Allow: /',
    detail: 'The wildcard user-agent block is set to allow all paths. This is the default behavior for most sites, ensuring that legitimate search engines and browsers can still access the site while AI crawlers are individually managed.',
    was: 'Disallow: /',
    now: 'Allow: /',
    note: 'All non-AI crawlers have unrestricted access',
    source: 'https://example.com/robots.txt'
  },
  {
    status: 'AI_BOT',
    headline: 'Google-Extended blocked from entire site',
    detail: 'Google-Extended is the Google crawler used for training Gemini models. The entire site is blocked because the description indicates the content is proprietary research that should not be used for AI training.',
    was: 'Allow: /',
    now: 'Disallow: /',
    note: 'Google cannot use this site for Gemini training',
    source: 'https://example.com/robots.txt'
  }
];

// Helper functions
function line(text) {
  console.log(C.dim + '  ' + text + C.reset);
}

function endline() {
  console.log('');
}

function renderFindings(items) {
  console.log('\n' + C.bold + '📋 Analysis Results:' + C.reset + '\n');
  
  for (const item of items) {
    const status = STATUS[item.status] || { glyph: '?', color: C.reset, label: 'Unknown' };
    console.log(`${status.color}${status.glyph} ${C.bold}${item.headline}${C.reset}`);
    console.log(`   ${item.detail}`);
    console.log(`   ${C.dim}→ ${item.note}${C.reset}`);
    if (item.source) {
      console.log(`   ${C.dim}Source: ${item.source}${C.reset}`);
    }
    console.log('');
  }
}

function renderSummary(items, outputPath) {
  const rules = items.filter(i => i.status === 'RULE').length;
  const bots = items.filter(i => i.status === 'AI_BOT').length;
  const conflicts = items.filter(i => i.status === 'CONFLICT').length;
  const fails = items.filter(i => i.status === 'FAIL').length;
  
  console.log(C.bold + '📊 Summary:' + C.reset);
  console.log(`   ${C.green}${rules} rules applied${C.reset}`);
  console.log(`   ${C.teal}${bots} AI crawlers configured${C.reset}`);
  if (conflicts > 0) console.log(`   ${C.amber}${conflicts} conflicts found${C.reset}`);
  if (fails > 0) console.log(`   ${C.red}${fails} failures${C.reset}`);
  
  if (outputPath) {
    console.log(`\n   ${C.green}✅ Output written to: ${outputPath}${C.reset}`);
  }
  console.log('');
}

async function runDemo() {
  console.log(C.bold + '\n🤖 Robots.txt AI Crawler Generator - Demo Mode' + C.reset + '\n');
  
  const items = [...DEMO];
  line('Fetching existing robots.txt from example.com...');
  await new Promise(r => setTimeout(r, 100));
  line('FAIL: Could not fetch existing robots.txt from example.com');
  endline();
  
  line('Analyzing site description for AI training restrictions...');
  await new Promise(r => setTimeout(r, 200));
  line('Identified 14 AI crawlers to configure');
  endline();
  
  line('Generating robots.txt rules...');
  await new Promise(r => setTimeout(r, 150));
  line('Generated 6 rules for AI crawler access');
  endline();
  
  line('Validating rules for conflicts...');
  await new Promise(r => setTimeout(r, 100));
  line('Found 1 conflict between Allow and Disallow directives');
  endline();
  
  renderFindings(items);
  renderSummary(items, './robots-txt-generator-demo.html');
  
  // Generate demo robots.txt
  const demoContent = generateDemoRobotsTxt();
  fs.writeFileSync('./robots.txt.demo', demoContent);
  console.log(`   ${C.green}✅ Demo robots.txt written to: ./robots.txt.demo${C.reset}\n`);
}

function generateDemoRobotsTxt() {
  let content = '# Generated by robots.txt AI Crawler Generator (Demo)\n';
  content += '# This is a demo file - not for production use\n\n';
  
  for (const crawler of AI_CRAWLERS) {
    content += `# ${crawler.note}\n`;
    content += `User-agent: ${crawler.name}\n`;
    content += 'Disallow: /private/\n';
    content += 'Disallow: /admin/\n';
    content += 'Allow: /public/\n';
    content += 'Allow: /blog/\n\n';
  }
  
  content += '# Default rule for all other bots\n';
  content += 'User-agent: *\n';
  content += 'Allow: /\n\n';
  content += 'Sitemap: https://example.com/sitemap.xml\n';
  
  return content;
}

async function run(url, description) {
  console.log(C.bold + `\n🤖 Robots.txt AI Crawler Generator` + C.reset + '\n');
  console.log(`   URL: ${C.dim}${url}${C.reset}`);
  console.log(`   Description: ${C.dim}${description}${C.reset}\n`);
  
  const items = [];
  let existingRobots = '';
  
  // Step 1: Fetch existing robots.txt
  line('Fetching existing robots.txt...');
  try {
    const response = await fetch(url + '/robots.txt');
    if (response.ok) {
      existingRobots = await response.text();
      line('Found existing robots.txt with ' + existingRobots.split('\n').length + ' lines');
    } else if (response.status === 404) {
      line('No existing robots.txt (404) - starting fresh');
    } else {
      items.push({
        status: 'FAIL',
        headline: 'Could not fetch existing robots.txt from ' + url,
        detail: 'HTTP request returned status ' + response.status + '. The generated file will be a fresh robots.txt without merging existing rules.',
        was: '',
        now: 'Generated fresh robots.txt',
        note: 'Existing rules not preserved; review manually',
        source: url + '/robots.txt'
      });
    }
  } catch (e) {
    items.push({
      status: 'FAIL',
      headline: 'Could not fetch existing robots.txt from ' + url,
      detail: 'Fetch failed with error: ' + e.message + '. The generated file will be a fresh robots.txt without merging existing rules.',
      was: '',
      now: 'Generated fresh robots.txt',
      note: 'Existing rules not preserved; review manually',
      source: url + '/robots.txt'
    });
  }
  endline();
  
  // Step 2: Analyze description (simplified - no AI model in standalone version)
  line('Analyzing site description for AI training restrictions...');
  
  // Simple analysis based on keywords in description
  const disallowPaths = [];
  const allowPaths = [];
  
  const descriptionLower = description.toLowerCase();
  
  if (descriptionLower.includes('private') || descriptionLower.includes('confidential') || 
      descriptionLower.includes('internal') || descriptionLower.includes('sensitive')) {
    disallowPaths.push({ path: '/private/', why: 'Contains private/confidential content' });
  }
  
  if (descriptionLower.includes('admin') || descriptionLower.includes('dashboard') || 
      descriptionLower.includes('backoffice')) {
    disallowPaths.push({ path: '/admin/', why: 'Admin area should not be crawled' });
  }
  
  if (descriptionLower.includes('api') && !descriptionLower.includes('public api')) {
    disallowPaths.push({ path: '/api/', why: 'API endpoints blocked for AI training' });
  }
  
  if (descriptionLower.includes('public') || descriptionLower.includes('blog') || 
      descriptionLower.includes('documentation')) {
    allowPaths.push({ path: '/public/', why: 'Public content can be used for training' });
  }
  
  if (descriptionLower.includes('open source') || descriptionLower.includes('open-source')) {
    allowPaths.push({ path: '/', why: 'Open source content can be used for training' });
  }
  
  // Default: block all if no specific paths identified
  if (disallowPaths.length === 0 && allowPaths.length === 0) {
    disallowPaths.push({ path: '/', why: 'Default: block all AI crawlers' });
  }
  
  line('Identified ' + disallowPaths.length + ' paths to disallow and ' + allowPaths.length + ' paths to allow');
  endline();
  
  // Step 3: Validate paths
  const validPaths = [];
  for (const d of disallowPaths) {
    if (d.path && d.path.startsWith('/')) {
      validPaths.push({ path: d.path, why: d.why || 'No reason provided', allow: false });
    }
  }
  
  for (const a of allowPaths) {
    if (a.path && a.path.startsWith('/')) {
      validPaths.push({ path: a.path, why: a.why || 'No reason provided', allow: true });
    }
  }
  
  // Step 4: Check for conflicts
  for (let i = 0; i < validPaths.length; i++) {
    for (let j = i + 1; j < validPaths.length; j++) {
      if (validPaths[i].path === validPaths[j].path && validPaths[i].allow !== validPaths[j].allow) {
        items.push({
          status: 'CONFLICT',
          headline: 'Conflicting rules for path ' + validPaths[i].path,
          detail: 'The path "' + validPaths[i].path + '" has both Allow and Disallow directives. The Allow directive will take precedence in most crawlers.',
          was: 'Allow: ' + (validPaths[i].allow ? validPaths[i].path : '') + ' and Disallow: ' + (validPaths[i].allow ? '' : validPaths[i].path),
          now: 'Allow: ' + validPaths[i].path,
          note: 'Disallow ignored due to Allow directive',
          source: url + '/robots.txt'
        });
      }
    }
  }
  
  // Step 5: Generate robots.txt content
  line('Generating robots.txt...');
  let robotsContent = '# Generated by robots.txt AI Crawler Generator\n';
  robotsContent += '# Generated for: ' + url + '\n';
  robotsContent += '# Description: ' + description + '\n\n';
  
  for (const crawler of AI_CRAWLERS) {
    robotsContent += '# ' + crawler.note + '\n';
    robotsContent += 'User-agent: ' + crawler.name + '\n';
    
    for (const vp of validPaths) {
      if (vp.allow) {
        robotsContent += 'Allow: ' + vp.path + '\n';
        items.push({
          status: 'AI_BOT',
          headline: crawler.name + ' allowed to crawl ' + vp.path,
          detail: 'The path "' + vp.path + '" is allowed for ' + crawler.name + ' because: ' + vp.why,
          was: '',
          now: 'Allow: ' + vp.path,
          note: vp.why,
          source: url + '/robots.txt'
        });
      } else {
        robotsContent += 'Disallow: ' + vp.path + '\n';
        items.push({
          status: 'AI_BOT',
          headline: crawler.name + ' blocked from ' + vp.path,
          detail: 'The path "' + vp.path + '" is disallowed for ' + crawler.name + ' because: ' + vp.why,
          was: '',
          now: 'Disallow: ' + vp.path,
          note: vp.why,
          source: url + '/robots.txt'
        });
      }
    }
    robotsContent += '\n';
  }
  
  // Default * block
  robotsContent += '# Default rule for all other bots\n';
  robotsContent += 'User-agent: *\n';
  robotsContent += 'Allow: /\n\n';
  
  // Sitemap
  robotsContent += 'Sitemap: ' + url + '/sitemap.xml\n';
  
  items.push({
    status: 'RULE',
    headline: 'Default * block set to Allow: /',
    detail: 'The wildcard user-agent block is set to allow all paths. This ensures that legitimate search engines and browsers can still access the site while AI crawlers are individually managed.',
    was: '',
    now: 'Allow: /',
    note: 'All non-AI crawlers have unrestricted access',
    source: url + '/robots.txt'
  });
  
  // Write file
  if (existingRobots) {
    robotsContent = '# Merged with existing robots.txt\n' + existingRobots + '\n\n# AI Crawler rules added below:\n' + robotsContent;
  }
  
  const outputPath = './robots.txt';
  try {
    fs.writeFileSync(outputPath, robotsContent);
    items.push({
      status: 'RULE',
      headline: 'Robots.txt written to ' + outputPath,
      detail: 'The file contains ' + AI_CRAWLERS.length + ' AI crawler blocks with specific Allow/Disallow directives. Total file size: ' + robotsContent.length + ' bytes.',
      was: '',
      now: 'Written to ' + outputPath,
      note: 'Review and test before deploying',
      source: outputPath
    });
    line('Wrote robots.txt with ' + AI_CRAWLERS.length + ' AI crawler rules');
  } catch (e) {
    items.push({
      status: 'FAIL',
      headline: 'Could not write robots.txt',
      detail: 'File write failed: ' + e.message + '. The generated content is not saved.',
      was: '',
      now: '',
      note: 'File not written; check permissions',
      source: outputPath
    });
  }
  endline();
  
  renderFindings(items);
  renderSummary(items, outputPath);
  
  return items;
}

// Main execution
async function main() {
  const args = process.argv.slice(2);
  
  if (args.includes('--demo') || args.length === 0) {
    await runDemo();
    process.exit(0);
  }
  
  if (args.length < 2) {
    console.log('Usage:');
    console.log('  node robots-generator.js <url> <description>');
    console.log('  node robots-generator.js --demo');
    console.log('  node robots-generator.js - <description> (read URL from stdin)');
    process.exit(1);
  }
  
  let url = args[0];
  let description = args.slice(1).join(' ');
  
  if (url === '-') {
    // Read URL from stdin
    const readline = require('readline');
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout
    });
    
    url = await new Promise(resolve => {
      rl.question('Enter site URL: ', answer => {
        rl.close();
        resolve(answer);
      });
    });
  }
  
  // Validate URL
  if (!url.startsWith('http://') && !url.startsWith('https://')) {
    url = 'https://' + url;
  }
  
  await run(url, description);
}

// Check if fetch is available (Node 18+)
if (typeof fetch === 'undefined') {
  console.log('This script requires Node.js 18+ with native fetch support.');
  console.log('Please upgrade Node.js or use a polyfill like node-fetch.');
  process.exit(1);
}

main().catch(console.error);
