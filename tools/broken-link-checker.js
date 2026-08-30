#!/usr/bin/env node
// www.ammarimtiaz.com
// linkedin.com/in/ammarimtiaz
// github.com/4mmar1mtiaz

/**
 * Broken Link Checker - Standalone Script
 * 
 * Crawls a website and checks all internal links for issues.
 * 
 * Usage:
 *   node broken-link-checker.js https://example.com
 *   cat sitemap.xml | node broken-link-checker.js -
 *   node broken-link-checker.js --demo
 */

// Import required modules
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

// Color constants
const C = {
  reset: '\x1b[0m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  amber: '\x1b[33m',
  teal: '\x1b[36m',
  white: '\x1b[37m',
  dim: '\x1b[2m',
  bold: '\x1b[1m'
};

// Configuration
const PITCH = "Check broken links across all pages on a website, with per-link causes and suggested fixes.";
const USAGE = [
  ['<url>', 'start crawling from this URL'],
  ['-', 'read a sitemap URL from stdin'],
  ['--demo', 'see the output, spend nothing']
];

const STATUS = {
  DEAD: { glyph: 'x', color: C.red, label: 'Dead' },
  SERVER_ERROR: { glyph: '!', color: C.red, label: 'Server Error' },
  CHAIN: { glyph: '>', color: C.amber, label: 'Chain' },
  UNREACHABLE: { glyph: '?', color: C.amber, label: 'Unreachable' },
  MIXED: { glyph: '*', color: C.teal, label: 'Mixed Content' },
  SUMMARY: { glyph: '=', color: C.teal, label: 'Summary' },
  FAIL: { glyph: '-', color: C.red, label: 'Crawl Failure' }
};

const ITEM_NOUN = 'link';
const NOTE_LABEL = 'Suggested Fix';
const NO_SEARCH_NOTE = 'No live search is performed — all results come from crawling and checking links.';
const SUMMARY_NOTE = (items) => {
  const dead = items.filter(i => i.status === 'DEAD').length;
  const server = items.filter(i => i.status === 'SERVER_ERROR').length;
  const chain = items.filter(i => i.status === 'CHAIN').length;
  const unreachable = items.filter(i => i.status === 'UNREACHABLE').length;
  const mixed = items.filter(i => i.status === 'MIXED').length;
  const total = dead + server + chain + unreachable + mixed;
  if (total === 0) return 'All links are healthy.';
  return `Found ${total} broken or problematic link${total !== 1 ? 's' : ''}: ${dead} dead, ${server} server error, ${chain} redirect chain, ${unreachable} unreachable, ${mixed} mixed content.`;
};

const DEMO = [
  {
    status: 'DEAD',
    headline: '404 on /about/team.html',
    was: 'https://example.com/about/team.html',
    now: '404 Not Found',
    detail: 'The page at /about/team.html returns a 404 status code. This link was found on the homepage and in the footer navigation. The team page may have been moved or deleted during a site reorganization.',
    note: 'Remove the link or update it to /about/our-team/',
    source: 'https://example.com/'
  },
  {
    status: 'CHAIN',
    headline: 'Redirect chain of 4 hops on /products/old-widget',
    was: 'https://example.com/products/old-widget',
    now: 'https://shop.example.com/widgets/v2',
    detail: 'This link goes through 4 successive redirects: a 301 to /products/widget, a 302 to /widgets, a 301 to shop.example.com, and a 301 to /widgets/v2. Such long chains hurt page load speed and may break if any intermediate link changes.',
    note: 'Replace with the final target: https://shop.example.com/widgets/v2',
    source: 'https://example.com/products'
  },
  {
    status: 'SERVER_ERROR',
    headline: '500 error on /api/status',
    was: 'https://example.com/api/status',
    now: '500 Internal Server Error',
    detail: 'The API endpoint returns a 500 error, likely due to a database connection timeout or uncaught exception. This impacts a client-side JavaScript feature that displays live status updates on the dashboard page.',
    note: 'Investigate server logs for the /api/status endpoint and fix the backend error',
    source: 'https://example.com/dashboard'
  },
  {
    status: 'UNREACHABLE',
    headline: 'Connection timeout on https://cdn.example.net/styles.css',
    was: 'https://cdn.example.net/styles.css',
    now: 'ETIMEDOUT after 10 seconds',
    detail: 'The CDN host cdn.example.net did not respond within the 10-second timeout. This could be a DNS issue, a firewall blocking the request, or the CDN service being down. All pages referencing this stylesheet will appear unstyled.',
    note: 'Check DNS resolution for cdn.example.net and verify the CDN service is running',
    source: 'https://example.com/'
  },
  {
    status: 'MIXED',
    headline: 'HTTP image on HTTPS page',
    was: 'http://cdn.example.com/logo.png',
    now: 'Mixed content warning',
    detail: 'An image loaded over HTTP on an HTTPS page triggers a mixed content warning in browsers. While the image still loads, the browser displays a "Not Secure" warning in the address bar, eroding user trust.',
    note: 'Change the URL to https://cdn.example.com/logo.png',
    source: 'https://example.com/contact'
  },
  {
    status: 'FAIL',
    headline: 'Could not crawl /downloads page',
    was: '',
    now: 'Failed to fetch',
    detail: 'The /downloads page returned a response that could not be parsed as HTML — it appeared to be a binary file download. No links from this page were checked.',
    note: 'Ensure the page serves HTML content or add a Content-Type header',
    source: 'https://example.com/downloads'
  }
];

// Utility functions
function out(...args) {
  console.log(...args);
}

function line(msg) {
  out(`${C.dim}${msg}${C.reset}`);
}

function endline() {
  out('');
}

function colorize(color, text) {
  return `${color}${text}${C.reset}`;
}

function renderFindings(items) {
  let output = '';
  
  for (const item of items) {
    const statusConfig = STATUS[item.status];
    if (!statusConfig) continue;
    
    const glyph = colorize(statusConfig.color, statusConfig.glyph);
    const label = colorize(statusConfig.color, statusConfig.label);
    const headline = colorize(C.bold, item.headline);
    
    output += `\n${glyph} ${label} | ${headline}\n`;
    output += `  ${colorize(C.dim, 'Was:')}     ${item.was || 'N/A'}\n`;
    output += `  ${colorize(C.dim, 'Now:')}     ${item.now}\n`;
    
    if (item.detail) {
      output += `  ${colorize(C.dim, 'Detail:')}  ${item.detail}\n`;
    }
    
    if (item.note) {
      output += `  ${colorize(C.teal, 'Fix:')}     ${item.note}\n`;
    }
    
    if (item.source) {
      output += `  ${colorize(C.dim, 'Source:')}  ${item.source}\n`;
    }
    
    output += '\n';
  }
  
  return output;
}

function renderSummary(items, htmlPath) {
  const totalPages = items.filter(i => i.status === 'SUMMARY').length;
  const summaryItem = items.find(i => i.status === 'SUMMARY');
  
  if (summaryItem) {
    out(colorize(C.bold, summaryItem.detail));
    out(colorize(C.green, summaryItem.note));
  }
  
  if (htmlPath) {
    out(colorize(C.dim, `\nHTML report saved to: ${htmlPath}`));
  }
}

function buildHTML({ title, items, pitch, noteLabel, summaryNote, statuses }) {
  let html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title}</title>
  <style>
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      max-width: 900px;
      margin: 0 auto;
      padding: 20px;
      background: #f5f5f5;
      color: #333;
    }
    h1 {
      color: #333;
      border-bottom: 2px solid #ddd;
      padding-bottom: 10px;
    }
    .pitch {
      background: #e8f4f8;
      padding: 15px;
      border-radius: 5px;
      margin-bottom: 20px;
    }
    .summary {
      background: #f0f8f0;
      padding: 15px;
      border-radius: 5px;
      margin-bottom: 20px;
    }
    .item {
      background: white;
      border: 1px solid #ddd;
      border-radius: 5px;
      padding: 15px;
      margin-bottom: 15px;
    }
    .item-header {
      display: flex;
      align-items: center;
      gap: 10px;
      margin-bottom: 10px;
    }
    .status-badge {
      padding: 3px 8px;
      border-radius: 3px;
      color: white;
      font-size: 12px;
      font-weight: bold;
    }
    .status-DEAD { background: #e74c3c; }
    .status-SERVER_ERROR { background: #c0392b; }
    .status-CHAIN { background: #f39c12; }
    .status-UNREACHABLE { background: #e67e22; }
    .status-MIXED { background: #1abc9c; }
    .status-FAIL { background: #e74c3c; }
    .status-SUMMARY { background: #3498db; }
    .headline {
      font-size: 16px;
      font-weight: bold;
      color: #333;
    }
    .detail-row {
      margin: 5px 0;
      color: #666;
    }
    .detail-label {
      font-weight: bold;
      color: #999;
      min-width: 80px;
      display: inline-block;
    }
    .fix-note {
      background: #fff3cd;
      border: 1px solid #ffc107;
      padding: 10px;
      border-radius: 3px;
      margin-top: 10px;
    }
    .fix-label {
      font-weight: bold;
      color: #856404;
    }
  </style>
</head>
<body>
  <h1>${title}</h1>
  <div class="pitch">${pitch}</div>
  <div class="summary"><strong>Summary:</strong> ${summaryNote}</div>`;

  for (const item of items) {
    const statusClass = `status-${item.status}`;
    html += `
  <div class="item">
    <div class="item-header">
      <span class="status-badge ${statusClass}">${item.status}</span>
      <span class="headline">${item.headline}</span>
    </div>
    <div class="detail-row"><span class="detail-label">Was:</span> ${item.was || 'N/A'}</div>
    <div class="detail-row"><span class="detail-label">Now:</span> ${item.now}</div>
    <div class="detail-row"><span class="detail-label">Detail:</span> ${item.detail}</div>
    <div class="detail-row"><span class="detail-label">Source:</span> ${item.source}</div>
    ${item.note ? `<div class="fix-note"><span class="fix-label">${noteLabel}:</span> ${item.note}</div>` : ''}
  </div>`;
  }

  html += `
  <p style="color: #999; font-size: 12px; margin-top: 30px;">${NO_SEARCH_NOTE}</p>
</body>
</html>`;

  return html;
}

async function runDemo(writeHTML) {
  line('Crawling demo site...');
  await new Promise(r => setTimeout(r, 200));
  line('Found 6 pages, 28 links...');
  await new Promise(r => setTimeout(r, 300));
  line('Checking links (10 concurrent)...');
  await new Promise(r => setTimeout(r, 400));
  line('Checked 28 links, 6 problems found.');
  await new Promise(r => setTimeout(r, 100));
  endline();

  const findings = renderFindings(DEMO);
  out(findings);

  if (writeHTML) {
    const htmlPath = './broken-link-checker-demo.html';
    const html = buildHTML({ 
      title: 'Broken Link Checker Demo', 
      items: DEMO,
      pitch: PITCH,
      noteLabel: NOTE_LABEL,
      summaryNote: SUMMARY_NOTE(DEMO),
      statuses: STATUS
    });
    fs.writeFileSync(htmlPath, html);
    renderSummary(DEMO, htmlPath);
  } else {
    renderSummary(DEMO, null);
  }
}

async function run(P, input, sourceName) {
  const visited = new Set();
  const pageLinks = new Map(); // pageUrl -> Set of linkUrls
  const items = [];
  const MAX_PAGES = 100;
  const TIMEOUT_MS = 10000;
  const queue = [input];
  const hostname = new URL(input).hostname;

  // Phase 1: Crawl
  line(`Crawling ${sourceName}...`);
  while (queue.length > 0 && visited.size < MAX_PAGES) {
    const pageUrl = queue.shift();
    if (visited.has(pageUrl)) continue;
    visited.add(pageUrl);

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
      const resp = await fetch(pageUrl, { signal: controller.signal });
      clearTimeout(timer);

      if (!resp.ok || !resp.headers.get('content-type')?.includes('text/html')) {
        if (resp.status < 200 || resp.status >= 400) {
          items.push({
            status: 'FAIL',
            headline: `Could not crawl ${pageUrl}`,
            was: '',
            now: `${resp.status} ${resp.statusText}`,
            detail: `The page at ${pageUrl} returned status ${resp.status} and could not be parsed for links.`,
            note: 'Ensure the page is accessible and serves HTML content',
            source: sourceName
          });
        }
        continue;
      }

      const html = await resp.text();
      const links = extractLinks(html, pageUrl);
      const pageLinkSet = new Set();

      for (const link of links) {
        try {
          const url = new URL(link, pageUrl);
          if (url.hostname === hostname) {
            pageLinkSet.add(url.href);
            if (!visited.has(url.href) && !queue.includes(url.href)) {
              queue.push(url.href);
            }
          }
        } catch (e) {
          // invalid URL, skip
        }
      }

      pageLinks.set(pageUrl, pageLinkSet);
      line(`Crawled ${visited.size} pages, ${pageLinks.size} page maps`);
    } catch (err) {
      items.push({
        status: 'FAIL',
        headline: `Could not fetch ${pageUrl}`,
        was: '',
        now: err.message || 'Unknown error',
        detail: `The crawler failed to fetch ${pageUrl}: ${err.message}. No links from this page were checked.`,
        note: 'Verify the page URL is correct and the server is reachable',
        source: sourceName
      });
    }
  }

  // Phase 2: Collect all links with their source pages
  const linkSourceMap = new Map(); // linkUrl -> Set of pageUrls
  for (const [pageUrl, links] of pageLinks) {
    for (const link of links) {
      if (!linkSourceMap.has(link)) {
        linkSourceMap.set(link, new Set());
      }
      linkSourceMap.get(link).add(pageUrl);
    }
  }

  const allLinks = Array.from(linkSourceMap.keys());
  const CHECK_CONCURRENCY = 10;

  // Phase 3: Check links
  line(`Checking ${allLinks.length} links...`);
  const checkResults = await mapLimit(allLinks, CHECK_CONCURRENCY, async (linkUrl) => {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
      
      // HEAD request
      let resp;
      try {
        resp = await fetch(linkUrl, { method: 'HEAD', signal: controller.signal });
      } catch (e) {
        if (e.message?.includes('405') || e.message?.includes('Method Not Allowed')) {
          // Retry with GET
          resp = await fetch(linkUrl, { method: 'GET', signal: controller.signal });
        } else {
          throw e;
        }
      }
      clearTimeout(timer);

      const status = resp.status;
      const chainLength = resp.redirected ? resp.url.split('/').length - linkUrl.split('/').length : 1;
      
      // Determine status
      let resultStatus;
      let detail;
      let note;

      if (status >= 200 && status < 300) {
        return null; // OK, skip
      } else if (status >= 400 && status < 500) {
        resultStatus = 'DEAD';
        detail = `The link returned HTTP ${status} (${resp.statusText}). A ${status} status indicates the resource is not available at this URL.`;
        note = `Remove or update the link to point to a working URL`;
      } else if (status >= 500 && status < 600) {
        resultStatus = 'SERVER_ERROR';
        detail = `The server returned HTTP ${status} (${resp.statusText}). This is a server-side issue that may be temporary or permanent.`;
        note = `Check server logs and fix the underlying issue on the server`;
      } else {
        return null; // Unhandled status, skip
      }

      // Check for mixed content
      const pageUrl = Array.from(linkSourceMap.get(linkUrl))[0];
      const pageIsHttps = pageUrl.startsWith('https://');
      const linkIsHttp = linkUrl.startsWith('http://');
      if (pageIsHttps && linkIsHttp) {
        resultStatus = 'MIXED';
        detail = `This HTTP link is referenced from an HTTPS page (${pageUrl}). Browsers will show a mixed content warning.`;
        note = `Change the URL to use HTTPS: ${linkUrl.replace('http://', 'https://')}`;
      }

      // Check redirect chain
      if (chainLength > 2) {
        resultStatus = 'CHAIN';
        detail = `This link goes through ${chainLength} redirects. Long redirect chains slow down page loads and can break if any intermediate URL changes.`;
        note = `Update the link to point directly to the final destination URL`;
      }

      // Check for network errors
      if (resp.status === 0 || !resp.ok) {
        resultStatus = 'UNREACHABLE';
        detail = `Could not reach the server at ${new URL(linkUrl).hostname}. The request timed out or the DNS lookup failed.`;
        note = `Verify the domain resolves correctly and the server is online`;
      }

      const sourcePages = Array.from(linkSourceMap.get(linkUrl));
      const headlineSource = sourcePages[0] || sourceName;

      return {
        status: resultStatus,
        headline: `${resultStatus === 'DEAD' ? status : resultStatus} on ${new URL(linkUrl).pathname}`,
        was: linkUrl,
        now: `${status}${chainLength > 1 ? ` (${chainLength} redirects)` : ''}${resp.statusText ? ' ' + resp.statusText : ''}`,
        detail,
        note,
        source: headlineSource
      };
    } catch (err) {
      // Network error
      const sourcePages = Array.from(linkSourceMap.get(linkUrl));
      return {
        status: 'UNREACHABLE',
        headline: `Network error on ${new URL(linkUrl).pathname}`,
        was: linkUrl,
        now: err.message || 'Unknown network error',
        detail: `Failed to check link ${linkUrl}: ${err.message}. The server may be down or unreachable from this network.`,
        note: 'Verify network connectivity and check if the server is online',
        source: sourcePages[0] || sourceName
      };
    }
  });

  // Filter out nulls (OK links) and add to items
  for (const result of checkResults) {
    if (result) {
      items.push(result);
    }
  }

  // Phase 4: Build summary
  const counts = {};
  for (const key of Object.keys(STATUS)) {
    counts[key] = items.filter(i => i.status === key).length;
  }

  items.push({
    status: 'SUMMARY',
    headline: 'Link Check Summary',
    was: '',
    now: '',
    detail: `Checked ${allLinks.length} links across ${visited.size} pages. ${items.length - 1} problematic link(s) found.`,
    note: SUMMARY_NOTE(items),
    source: sourceName
  });

  endline();

  // Render
  const findings = renderFindings(items);
  out(findings);
  return items;
}

function extractLinks(html, baseUrl) {
  const links = [];
  // Simple regex-based link extraction
  const hrefRegex = /href=["']([^"']+)["']/gi;
  const srcRegex = /src=["']([^"']+)["']/gi;
  let match;
  
  while ((match = hrefRegex.exec(html)) !== null) {
    const href = match[1].trim();
    if (href && !href.startsWith('#') && !href.startsWith('javascript:')) {
      links.push(href);
    }
  }
  
  while ((match = srcRegex.exec(html)) !== null) {
    const src = match[1].trim();
    if (src) {
      links.push(src);
    }
  }
  
  return links;
}

// Concurrency helper
async function mapLimit(array, limit, fn) {
  const results = [];
  const executing = [];
  
  for (const [index, item] of array.entries()) {
    const p = Promise.resolve().then(() => fn(item, index, array));
    results.push(p);
    
    if (limit <= array.length) {
      const e = p.then(() => executing.splice(executing.indexOf(e), 1));
      executing.push(e);
      if (executing.length >= limit) {
        await Promise.race(executing);
      }
    }
  }
  
  return Promise.all(results);
}

// Main entry point
async function main() {
  const args = process.argv.slice(2);
  
  if (args.includes('--help') || args.length === 0) {
    out(`\n${colorize(C.bold, 'Broken Link Checker')}\n`);
    out(`${PITCH}\n`);
    out(`${colorize(C.bold, 'Usage:')}\n`);
    for (const [arg, desc] of USAGE) {
      out(`  ${colorize(C.green, arg)}  ${desc}`);
    }
    out('');
    return;
  }
  
  if (args.includes('--demo')) {
    await runDemo(true);
    return;
  }
  
  let input;
  let sourceName;
  
  if (args[0] === '-') {
    // Read from stdin
    const stdin = fs.readFileSync(0, 'utf-8').trim();
    input = stdin;
    sourceName = 'stdin';
  } else {
    input = args[0];
    sourceName = input;
  }
  
  // Validate URL
  try {
    new URL(input);
  } catch (e) {
    out(`${colorize(C.red, 'Error:')} Invalid URL: ${input}`);
    process.exit(1);
  }
  
  await run(process, input, sourceName);
}

// Run the script
main().catch(err => {
  out(`${colorize(C.red, 'Error:')} ${err.message}`);
  process.exit(1);
});
