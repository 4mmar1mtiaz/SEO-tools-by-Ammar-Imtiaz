#!/usr/bin/env node
/*
 * www.ammarimtiaz.com
 * linkedin.com/in/ammarimtiaz
 * github.com/4mmar1mtiaz
 */

import { createInterface } from 'readline';
import { writeFile } from 'fs/promises';

const C = {
  reset: '\x1b[0m',
  bright: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  amber: '\x1b[33m',
  blue: '\x1b[34m',
  teal: '\x1b[36m',
  grey: '\x1b[90m'
};

const PITCH = "Check which AI crawlers a robots.txt allows or blocks, and what that means for your site.";

const USAGE = [
  ['<url>', 'check robots.txt for a URL'],
  ['-', 'read stdin'],
  ['--demo', 'see the output, spend nothing']
];

const STATUS = {
  ALLOWED: { glyph: '+', color: C.green, label: 'Allowed' },
  BLOCKED: { glyph: '-', color: C.red, label: 'Blocked' },
  BLOCKED_BY_DEFAULT: { glyph: '~', color: C.amber, label: 'BlockedByDefault' },
  DEFAULT: { glyph: '=', color: C.teal, label: 'Default' },
  NO_ROBOTS: { glyph: '?', color: C.amber, label: 'NoRobots' },
  FAIL: { glyph: 'x', color: C.red, label: 'Error' }
};

const ITEM_NOUN = "crawler status";
const NOTE_LABEL = "Consequence";
const NO_SEARCH_NOTE = "No live search is performed; this tool only checks robots.txt rules.";
const SUMMARY_NOTE = (items) => {
  const allowed = items.filter(i => i.status === 'ALLOWED').length;
  const blocked = items.filter(i => i.status === 'BLOCKED' || i.status === 'BLOCKED_BY_DEFAULT').length;
  return `${allowed} allowed, ${blocked} blocked, ${items.length - allowed - blocked} other findings.`;
};

const DEMO = [
  {
    status: 'ALLOWED',
    headline: 'GPTBot — OpenAI (training) is allowed',
    detail: 'GPTBot, used by OpenAI to train models like GPT-4, is allowed access to the entire site. This means your content may be used for AI training purposes without restriction.',
    was: '',
    now: '',
    note: 'Your content may be used in OpenAI training datasets',
    source: 'https://example.com/robots.txt line 12'
  },
  {
    status: 'BLOCKED',
    headline: 'ClaudeBot — Anthropic (training) is blocked',
    detail: 'ClaudeBot, Anthropic\'s web crawler for training Claude models, is blocked via a Disallow: / rule at line 34. This prevents Anthropic from using your site for AI training.',
    was: '',
    now: '',
    note: 'Prevents Anthropic from using your content for training',
    source: 'https://example.com/robots.txt line 34'
  },
  {
    status: 'BLOCKED_BY_DEFAULT',
    headline: 'Google-Extended — Google (Gemini training) blocked by *',
    detail: 'Google-Extended, which powers Gemini model training, has no specific rule and falls under the wildcard * group that blocks everything. This was not an intentional block but a side effect of the catch-all rule.',
    was: '',
    now: '',
    note: 'Blocked only because the * group blocks all crawlers',
    source: 'https://example.com/robots.txt line 42'
  },
  {
    status: 'DEFAULT',
    headline: 'Wildcard * group allows all crawlers by default',
    detail: 'The User-agent: * directive at line 1 has no Disallow rules, meaning all unnamed crawlers are allowed. However, specific crawlers with their own groups may override this.',
    was: '',
    now: '',
    note: 'Default allow for all unspecified crawlers',
    source: 'https://example.com/robots.txt line 1'
  },
  {
    status: 'FAIL',
    headline: 'Could not fetch robots.txt from example.com',
    detail: 'The request to https://example.com/robots.txt failed with a network timeout after 10 seconds. The server may be unreachable or blocking automated requests.',
    was: '',
    now: '',
    note: 'Network error prevented analysis',
    source: 'https://example.com/robots.txt'
  },
  {
    status: 'NO_ROBOTS',
    headline: 'No robots.txt file found on test.example.com',
    detail: 'The server returned a 404 for robots.txt, which means all crawlers are allowed by default. No rules apply to any AI crawler accessing this site.',
    was: '',
    now: '',
    note: 'All crawlers implicitly allowed when no robots.txt exists',
    source: 'https://test.example.com/robots.txt'
  }
];

const CRAWLERS = [
  { agent: 'GPTBot', owner: 'OpenAI', purpose: 'training' },
  { agent: 'ChatGPT-User', owner: 'OpenAI', purpose: 'user-triggered fetch' },
  { agent: 'OAI-SearchBot', owner: 'OpenAI', purpose: 'search index' },
  { agent: 'ClaudeBot', owner: 'Anthropic', purpose: 'training' },
  { agent: 'Claude-User', owner: 'Anthropic', purpose: 'user-triggered' },
  { agent: 'Claude-SearchBot', owner: 'Anthropic', purpose: 'search' },
  { agent: 'PerplexityBot', owner: 'Perplexity', purpose: 'index' },
  { agent: 'Perplexity-User', owner: 'Perplexity', purpose: 'user-triggered' },
  { agent: 'Google-Extended', owner: 'Google', purpose: 'Gemini training' },
  { agent: 'Applebot-Extended', owner: 'Apple', purpose: 'training' },
  { agent: 'Bytespider', owner: 'ByteDance', purpose: 'training' },
  { agent: 'CCBot', owner: 'Common Crawl', purpose: 'training' },
  { agent: 'meta-externalagent', owner: 'Meta', purpose: 'training' },
  { agent: 'Amazonbot', owner: 'Amazon', purpose: 'training' }
];

function parseRobotsTxt(text) {
  const lines = text.split('\n');
  const groups = [];
  let currentGroup = null;
  let lineNumber = 0;

  for (const line of lines) {
    lineNumber++;
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    const lower = trimmed.toLowerCase();
    if (lower.startsWith('user-agent:')) {
      const agent = trimmed.slice('user-agent:'.length).trim();
      if (currentGroup && currentGroup.agents.length > 0) {
        groups.push(currentGroup);
      }
      currentGroup = { agents: [agent], rules: [], line: lineNumber };
    } else if (lower.startsWith('allow:')) {
      const path = trimmed.slice('allow:'.length).trim();
      if (currentGroup) {
        currentGroup.rules.push({ type: 'allow', path, line: lineNumber });
      }
    } else if (lower.startsWith('disallow:')) {
      const path = trimmed.slice('disallow:'.length).trim();
      if (currentGroup) {
        currentGroup.rules.push({ type: 'disallow', path, line: lineNumber });
      }
    } else if (lower.startsWith('crawl-delay:')) {
      const delay = trimmed.slice('crawl-delay:'.length).trim();
      if (currentGroup) {
        currentGroup.rules.push({ type: 'crawl-delay', value: delay, line: lineNumber });
      }
    } else if (lower.startsWith('sitemap:')) {
      const url = trimmed.slice('sitemap:'.length).trim();
      if (currentGroup) {
        currentGroup.rules.push({ type: 'sitemap', url, line: lineNumber });
      } else {
        groups.push({ agents: ['*'], rules: [{ type: 'sitemap', url, line: lineNumber }], line: lineNumber });
        currentGroup = null;
      }
    }
  }
  if (currentGroup && currentGroup.agents.length > 0) {
    groups.push(currentGroup);
  }
  return groups;
}

function matchAgent(agent, groups) {
  const agentLower = agent.toLowerCase();
  let bestGroup = null;
  let bestSpecificity = -1;

  for (const group of groups) {
    for (const a of group.agents) {
      const aLower = a.toLowerCase();
      if (aLower === agentLower) {
        if (1 > bestSpecificity) {
          bestSpecificity = 1;
          bestGroup = group;
        }
      } else if (aLower === '*') {
        if (0 > bestSpecificity) {
          bestSpecificity = 0;
          bestGroup = group;
        }
      }
    }
  }
  return bestGroup;
}

function matchPath(path, rules) {
  let bestRule = null;
  let bestLength = -1;

  for (const rule of rules) {
    if (rule.type !== 'allow' && rule.type !== 'disallow') continue;
    const rulePath = rule.path || '/';
    if (path.startsWith(rulePath)) {
      if (rulePath.length > bestLength) {
        bestLength = rulePath.length;
        bestRule = rule;
      } else if (rulePath.length === bestLength && bestRule && rule.type === 'allow' && bestRule.type === 'disallow') {
        bestRule = rule;
      }
    }
  }
  return bestRule;
}

function line(text) {
  process.stdout.write(text);
}

function endline() {
  process.stdout.write('\n');
}

function renderFindings(items) {
  endline();
  for (const item of items) {
    const status = STATUS[item.status] || { glyph: '?', color: C.grey, label: 'Unknown' };
    line(`${status.color}${status.glyph}${C.reset} ${C.bright}${item.headline}${C.reset}\n`);
    line(`  ${C.grey}${item.detail}${C.reset}\n`);
    if (item.note) {
      line(`  ${C.amber}${NOTE_LABEL}: ${item.note}${C.reset}\n`);
    }
    line(`  ${C.dim}Source: ${item.source}${C.reset}\n`);
    endline();
  }
}

function renderSummary(items, htmlPath) {
  const summary = SUMMARY_NOTE(items);
  line(`\n${C.bright}Summary:${C.reset} ${summary}\n`);
  if (htmlPath) {
    line(`${C.dim}HTML report saved to: ${htmlPath}${C.reset}\n`);
  }
}

function buildHTML({ items, title, noteLabel }) {
  let html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 800px; margin: 0 auto; padding: 20px; }
    h1 { color: #333; }
    .item { border: 1px solid #ddd; border-radius: 8px; padding: 16px; margin-bottom: 16px; }
    .status { display: inline-block; padding: 2px 8px; border-radius: 4px; font-size: 12px; font-weight: bold; }
    .status-ALLOWED { background: #d4edda; color: #155724; }
    .status-BLOCKED { background: #f8d7da; color: #721c24; }
    .status-BLOCKED_BY_DEFAULT { background: #fff3cd; color: #856404; }
    .status-DEFAULT { background: #d1ecf1; color: #0c5460; }
    .status-NO_ROBOTS { background: #fff3cd; color: #856404; }
    .status-FAIL { background: #f8d7da; color: #721c24; }
    .headline { font-size: 16px; font-weight: bold; margin: 8px 0; }
    .detail { color: #666; margin: 8px 0; }
    .note { color: #856404; background: #fff3cd; padding: 4px 8px; border-radius: 4px; margin: 8px 0; }
    .source { color: #999; font-size: 12px; }
  </style>
</head>
<body>
  <h1>${title}</h1>
  ${items.map(item => {
    const statusClass = `status-${item.status}`;
    const statusLabel = STATUS[item.status]?.label || item.status;
    return `
    <div class="item">
      <span class="status ${statusClass}">${statusLabel}</span>
      <div class="headline">${item.headline}</div>
      <div class="detail">${item.detail}</div>
      ${item.note ? `<div class="note">${noteLabel}: ${item.note}</div>` : ''}
      <div class="source">Source: ${item.source}</div>
    </div>`;
  }).join('')}
</body>
</html>`;
  return html;
}

async function run(P, input, sourceName) {
  const results = [];
  let robotsText = '';
  let sourceUrl = '';
  let isUrl = false;

  try {
    new URL(input);
    isUrl = true;
    sourceUrl = input.replace(/\/$/, '') + '/robots.txt';
  } catch {
    sourceUrl = sourceName || 'stdin';
  }

  if (isUrl) {
    line(`Fetching ${sourceUrl}...`);
    try {
      const response = await fetch(sourceUrl);
      if (response.status === 404) {
        endline();
        results.push({
          status: 'NO_ROBOTS',
          headline: 'No robots.txt file found',
          detail: 'The server returned a 404 for robots.txt, which means all crawlers are allowed by default. No rules apply to any AI crawler accessing this site.',
          was: '',
          now: '',
          note: 'All crawlers implicitly allowed when no robots.txt exists',
          source: sourceUrl
        });
        return results;
      }
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      robotsText = await response.text();
      endline();
    } catch (err) {
      endline();
      results.push({
        status: 'FAIL',
        headline: `Failed to fetch robots.txt`,
        detail: `Could not retrieve robots.txt from ${sourceUrl}: ${err.message}`,
        was: '',
        now: '',
        note: '',
        source: sourceUrl
      });
      return results;
    }
  } else {
    robotsText = input;
  }

  const groups = parseRobotsTxt(robotsText);
  const starGroup = groups.find(g => g.agents.some(a => a.toLowerCase() === '*'));
  const hasStar = !!starGroup;

  if (hasStar) {
    const starRules = starGroup.rules.filter(r => r.type === 'allow' || r.type === 'disallow');
    const starBlocked = starRules.length === 0 || starRules.some(r => r.type === 'disallow' && r.path === '/');
    results.push({
      status: 'DEFAULT',
      headline: `Wildcard * group ${starBlocked ? 'blocks' : 'allows'} all crawlers by default`,
      detail: starBlocked
        ? `The User-agent: * group at line ${starGroup.line} blocks all crawlers with Disallow: /. Specific crawler groups may override this.`
        : `The User-agent: * group at line ${starGroup.line} has no blocking rules, allowing all crawlers by default.`,
      was: '',
      now: '',
      note: starBlocked ? 'All unspecified crawlers are blocked' : 'All unspecified crawlers are allowed',
      source: `${sourceUrl} line ${starGroup.line}`
    });
  } else {
    results.push({
      status: 'DEFAULT',
      headline: 'No wildcard * group found',
      detail: 'There is no User-agent: * directive in this robots.txt, meaning all crawlers not explicitly named are allowed by default.',
      was: '',
      now: '',
      note: 'All crawlers implicitly allowed',
      source: sourceUrl
    });
  }

  for (const crawler of CRAWLERS) {
    line(`Checking ${crawler.agent}...`);
    const group = matchAgent(crawler.agent, groups);
    let status, headline, detail, note, source;

    if (!group) {
      if (hasStar && starGroup && starGroup.rules.some(r => r.type === 'disallow' && r.path === '/')) {
        status = 'BLOCKED_BY_DEFAULT';
        headline = `${crawler.agent} — ${crawler.owner} (${crawler.purpose}) blocked by default`;
        detail = `${crawler.agent}, used by ${crawler.owner} for ${crawler.purpose}, has no specific rule and is blocked by the wildcard * group's Disallow: / rule.`;
        note = 'Blocked only because the * group blocks all crawlers';
        source = `${sourceUrl} line ${starGroup.line}`;
      } else {
        status = 'ALLOWED';
        headline = `${crawler.agent} — ${crawler.owner} (${crawler.purpose}) is allowed`;
        detail = `${crawler.agent}, used by ${crawler.owner} for ${crawler.purpose}, has no specific rule and is allowed by default.`;
        note = '';
        source = sourceUrl;
      }
    } else {
      const rule = matchPath('/', group.rules);
      if (rule && rule.type === 'disallow') {
        status = 'BLOCKED';
        headline = `${crawler.agent} — ${crawler.owner} (${crawler.purpose}) is blocked`;
        detail = `${crawler.agent}, used by ${crawler.owner} for ${crawler.purpose}, is blocked by a Disallow rule at line ${rule.line}.`;
        note = `Prevents ${crawler.owner} from using your content for ${crawler.purpose}`;
        source = `${sourceUrl} line ${rule.line}`;
      } else {
        status = 'ALLOWED';
        headline = `${crawler.agent} — ${crawler.owner} (${crawler.purpose}) is allowed`;
        detail = `${crawler.agent}, used by ${crawler.owner} for ${crawler.purpose}, is allowed access to the entire site.`;
        note = `Your content may be used by ${crawler.owner} for ${crawler.purpose}`;
        source = sourceUrl;
      }
    }

    results.push({ status, headline, detail, was: '', now: '', note, source });
    endline();
  }

  return results;
}

async function runDemo(writeHTML) {
  line('Checking GPTBot...');
  endline();
  line('Checking ChatGPT-User...');
  endline();
  line('Checking OAI-SearchBot...');
  endline();
  line('Checking ClaudeBot...');
  endline();
  line('Checking Claude-User...');
  endline();
  line('Checking Claude-SearchBot...');
  endline();
  line('Checking PerplexityBot...');
  endline();
  line('Checking Perplexity-User...');
  endline();
  line('Checking Google-Extended...');
  endline();
  line('Checking Applebot-Extended...');
  endline();
  line('Checking Bytespider...');
  endline();
  line('Checking CCBot...');
  endline();
  line('Checking meta-externalagent...');
  endline();
  line('Checking Amazonbot...');
  endline();

  renderFindings(DEMO);

  if (writeHTML) {
    const htmlPath = './ai-crawler-checker-demo.html';
    const html = buildHTML({ items: DEMO, title: 'AI Crawler Checker Demo', noteLabel: NOTE_LABEL });
    await writeFile(htmlPath, html);
    renderSummary(DEMO, htmlPath);
  } else {
    renderSummary(DEMO, null);
  }
}

async function main() {
  const args = process.argv.slice(2);
  
  if (args.length === 0) {
    console.log(PITCH);
    console.log('\nUsage:');
    for (const [flag, desc] of USAGE) {
      console.log(`  ${flag.padEnd(20)} ${desc}`);
    }
    process.exit(0);
  }

  if (args[0] === '--demo') {
    const writeHTML = args.includes('--html');
    await runDemo(writeHTML);
    process.exit(0);
  }

  if (args[0] === '-') {
    const rl = createInterface({ input: process.stdin });
    let input = '';
    for await (const line of rl) {
      input += line + '\n';
    }
    const results = await run(null, input, 'stdin');
    renderFindings(results);
    renderSummary(results, null);
    process.exit(0);
  }

  const url = args[0];
  const results = await run(null, url);
  renderFindings(results);
  renderSummary(results, null);
  process.exit(0);
}

main().catch(console.error);
