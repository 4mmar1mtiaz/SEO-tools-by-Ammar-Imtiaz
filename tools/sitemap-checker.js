#!/usr/bin/env node
/*
 * www.ammarimtiaz.com
 * linkedin.com/in/ammarimtiaz
 * github.com/ammar1mtiaz
 */

// Sitemap Checker - Checks if your sitemap matches your actual site
// Usage: node sitemap-checker.js <url> [options]

const C = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  amber: '\x1b[33m',
  teal: '\x1b[36m',
  blue: '\x1b[34m',
  gray: '\x1b[90m'
};

const PITCH = 'Checks if your sitemap matches your actual site, finding dead links, redirects, and missing pages.';

const STATUS = {
  OK: { glyph: ' ', color: C.green, label: 'OK' },
  DEAD: { glyph: '!', color: C.red, label: 'DEAD' },
  REDIRECT: { glyph: '>', color: C.amber, label: 'REDIRECT' },
  ORPHAN: { glyph: '?', color: C.teal, label: 'ORPHAN' },
  DUPLICATE: { glyph: 'x', color: C.amber, label: 'DUPLICATE' },
  CONTRADICTION: { glyph: '*', color: C.red, label: 'CONTRADICTION' },
  FAIL: { glyph: '-', color: C.red, label: 'FAIL' }
};

const DEMO = [
  {
    status: 'DEAD',
    headline: 'https://example.com/old-product',
    was: 'sitemap.xml entry',
    now: 'HTTP 404',
    detail: 'This URL was listed in the sitemap but returns a 404 Not Found. The page has been removed from the site, but the sitemap was not updated.',
    note: 'Remove from sitemap or restore the page',
    source: 'https://example.com/sitemap.xml'
  },
  {
    status: 'REDIRECT',
    headline: 'https://example.com/blog/post-1',
    was: 'sitemap.xml entry',
    now: 'HTTP 301 -> https://example.com/blog/2024/post-1',
    detail: 'This URL redirects to a new location. The sitemap should list the final destination URL, not the redirecting one, to save crawlers an extra hop.',
    note: 'Update sitemap to the target URL',
    source: 'https://example.com/sitemap.xml'
  },
  {
    status: 'ORPHAN',
    headline: 'https://example.com/contact',
    was: 'not in sitemap',
    now: 'HTTP 200 (found by crawling)',
    detail: 'This page exists on the site but is not listed in the sitemap. Search engines may not discover it efficiently without a sitemap entry.',
    note: 'Add to sitemap for better indexing',
    source: 'https://example.com/contact'
  },
  {
    status: 'DUPLICATE',
    headline: 'https://example.com/about',
    was: 'listed twice in sitemap',
    now: 'HTTP 200',
    detail: 'This URL appears twice in the sitemap. While not harmful, duplicate entries waste crawl budget and should be cleaned up for maintenance purposes.',
    note: 'Remove duplicate entry from sitemap',
    source: 'https://example.com/sitemap.xml'
  },
  {
    status: 'CONTRADICTION',
    headline: 'https://example.com/private-page',
    was: 'noindex in sitemap',
    now: 'indexable (no noindex tag)',
    detail: 'The sitemap marks this URL with noindex, but the actual page does not have a noindex robots meta tag. This confuses search engines about whether to index it.',
    note: 'Add noindex tag to the page or remove from sitemap',
    source: 'https://example.com/sitemap.xml'
  },
  {
    status: 'OK',
    headline: 'https://example.com/',
    was: 'sitemap.xml entry',
    now: 'HTTP 200',
    detail: 'This homepage URL is correctly listed in the sitemap and returns a 200 OK status. No issues detected.',
    note: 'No action needed',
    source: 'https://example.com/sitemap.xml'
  }
];

// Helper functions
function line(msg = '') {
  console.log(msg);
}

function endline() {
  console.log();
}

function colorize(text, color) {
  return `${color}${text}${C.reset}`;
}

// Map limit for concurrency control
async function mapLimit(arr, limit, fn) {
  const results = [];
  const executing = [];
  
  for (const item of arr) {
    const p = Promise.resolve().then(() => fn(item));
    results.push(p);
    
    if (limit > 1) {
      const e = p.then(() => executing.splice(executing.indexOf(e), 1));
      executing.push(e);
      if (executing.length >= limit) {
        await Promise.race(executing);
      }
    }
  }
  
  return Promise.all(results);
}

function renderSummary(items, htmlPath) {
  const total = items.length;
  const counts = {};
  for (const item of items) {
    counts[item.status] = (counts[item.status] || 0) + 1;
  }
  
  line(colorize('═══════════════════════════════════════', C.bold));
  line(colorize('  Sitemap Checker Results', C.bold));
  line(colorize('═══════════════════════════════════════', C.bold));
  line();
  
  for (const [status, count] of Object.entries(counts)) {
    const s = STATUS[status];
    if (s) {
      line(`  ${colorize(s.glyph, s.color)} ${s.label}: ${count}`);
    }
  }
  
  line();
  line(`  Total findings: ${total}`);
  if (htmlPath) {
    line(`  HTML report: ${htmlPath}`);
  }
  line(colorize('───────────────────────────────────────', C.dim));
  line();
}

function renderFindings(items) {
  for (const item of items) {
    const s = STATUS[item.status];
    if (!s) continue;
    
    line();
    line(`${colorize(s.glyph, s.color)} ${colorize(s.label, s.color)}: ${item.headline}`);
    line(`  ${colorize('Was:', C.dim)} ${item.was}`);
    line(`  ${colorize('Now:', C.dim)} ${item.now}`);
    line(`  ${colorize('Detail:', C.dim)} ${item.detail}`);
    line(`  ${colorize('Fix:', C.dim)} ${item.note}`);
    line(`  ${colorize('Source:', C.dim)} ${item.source}`);
  }
  line();
}

async function runDemo() {
  line('Running demo with 6 hand-crafted findings...');
  await new Promise(r => setTimeout(r, 500));
  line('Analyzing sitemap entries...');
  await new Promise(r => setTimeout(r, 300));
  line('Checking server responses...');
  await new Promise(r => setTimeout(r, 400));
  line('Crawling site structure...');
  await new Promise(r => setTimeout(r, 300));
  endline();

  const items = DEMO;
  renderSummary(items, null);
  renderFindings(items);
}

async function run(siteUrl) {
  const items = [];
  const MAX_URLS = 200;
  let capped = false;

  // Step 1: Fetch sitemap
  line('Fetching sitemap...');
  let sitemapText;
  try {
    const response = await fetch(siteUrl + '/sitemap.xml');
    if (!response.ok) {
      items.push({
        status: 'FAIL',
        headline: `Failed to fetch sitemap from ${siteUrl}`,
        was: 'attempted sitemap.xml fetch',
        now: `HTTP ${response.status}`,
        detail: `The sitemap at ${siteUrl}/sitemap.xml returned status ${response.status}. Cannot proceed with sitemap analysis.`,
        note: 'Check that sitemap.xml exists and is accessible',
        source: `${siteUrl}/sitemap.xml`
      });
      endline();
      renderFindings(items);
      return items;
    }
    sitemapText = await response.text();
  } catch (err) {
    items.push({
      status: 'FAIL',
      headline: `Network error fetching sitemap from ${siteUrl}`,
      was: 'attempted sitemap.xml fetch',
      now: err.message,
      detail: `Could not connect to ${siteUrl}/sitemap.xml. Network error: ${err.message}`,
      note: 'Verify the URL is correct and the site is accessible',
      source: `${siteUrl}/sitemap.xml`
    });
    endline();
    renderFindings(items);
    return items;
  }

  // Step 2: Parse sitemap URLs
  line('Parsing sitemap entries...');
  const locRegex = /<loc>\s*([^<]+)\s*<\/loc>/gi;
  const allUrls = new Set();
  const urlCounts = new Map();
  let match;
  
  // Check if it's a sitemap index
  const isIndex = sitemapText.toLowerCase().includes('<sitemapindex');
  
  if (isIndex) {
    // Follow one level down
    const sitemapUrls = [];
    while ((match = locRegex.exec(sitemapText)) !== null) {
      sitemapUrls.push(match[1].trim());
    }
    
    line(`Found ${sitemapUrls.length} sitemap sub-indexes, fetching...`);
    for (const sitemapUrl of sitemapUrls.slice(0, 10)) {
      try {
        const response = await fetch(sitemapUrl);
        if (!response.ok) continue;
        const subText = await response.text();
        while ((match = locRegex.exec(subText)) !== null) {
          const url = match[1].trim();
          allUrls.add(url);
          urlCounts.set(url, (urlCounts.get(url) || 0) + 1);
        }
      } catch (err) {
        // Skip failed sub-sitemaps
      }
    }
  } else {
    while ((match = locRegex.exec(sitemapText)) !== null) {
      const url = match[1].trim();
      allUrls.add(url);
      urlCounts.set(url, (urlCounts.get(url) || 0) + 1);
    }
  }

  // Check for duplicates
  for (const [url, count] of urlCounts) {
    if (count > 1) {
      items.push({
        status: 'DUPLICATE',
        headline: url,
        was: `listed ${count} times in sitemap`,
        now: 'HTTP 200 (expected)',
        detail: `This URL appears ${count} times in the sitemap. Duplicate entries waste crawl budget and should be consolidated.`,
        note: 'Remove duplicate entries, keep only one',
        source: `${siteUrl}/sitemap.xml`
      });
    }
  }

  const sitemapUrls = Array.from(allUrls);
  if (sitemapUrls.length > MAX_URLS) {
    capped = true;
    sitemapUrls.length = MAX_URLS;
  }

  // Step 3: Check URLs with HEAD requests
  line(`Checking ${sitemapUrls.length} sitemap URLs with HEAD requests...`);
  const headResults = await mapLimit(sitemapUrls, 8, async (url) => {
    try {
      const response = await fetch(url, { method: 'HEAD' });
      const status = response.status;
      const redirectTarget = response.redirected ? response.url : null;
      return { url, status, redirectTarget };
    } catch (err) {
      return { url, status: 0, redirectTarget: null, error: err.message };
    }
  });

  // Step 4: Crawl site from root
  line('Crawling site structure (2 levels deep)...');
  const crawledUrls = new Set();
  const visitedUrls = new Set();
  
  async function crawlLevel(url, depth) {
    if (depth > 2 || visitedUrls.has(url)) return;
    visitedUrls.add(url);
    
    try {
      const response = await fetch(url);
      if (!response.ok) return;
      const text = await response.text();
      crawledUrls.add(url);
      
      // Parse links
      const linkRegex = /<a\s+(?:[^>]*?\s+)?href\s*=\s*["']([^"']+)["']/gi;
      let linkMatch;
      while ((linkMatch = linkRegex.exec(text)) !== null) {
        let href = linkMatch[1].trim();
        // Convert relative to absolute
        if (href.startsWith('/')) {
          href = new URL(href, siteUrl).toString();
        } else if (href.startsWith('http')) {
          // Keep as is
        } else {
          continue;
        }
        
        // Only follow internal links
        if (href.startsWith(siteUrl)) {
          if (depth < 2) {
            await crawlLevel(href, depth + 1);
          }
        }
      }
    } catch (err) {
      // Skip failed crawls
    }
  }
  
  await crawlLevel(siteUrl, 0);
  
  if (capped) {
    items.push({
      status: 'FAIL',
      headline: 'Sitemap truncated at 200 URLs',
      was: 'unlimited sitemap entries',
      now: 'limited to 200',
      detail: `The sitemap contains more than 200 URLs, but analysis was capped at 200 for performance. Only the first 200 entries were checked.`,
      note: 'Run with a smaller sitemap or increase the cap',
      source: `${siteUrl}/sitemap.xml`
    });
  }

  // Step 5: Compare and classify
  line('Comparing sitemap with crawled pages...');
  const sitemapChecked = new Set();
  
  for (const result of headResults) {
    sitemapChecked.add(result.url);
    
    if (result.status === 0) {
      items.push({
        status: 'FAIL',
        headline: result.url,
        was: 'sitemap.xml entry',
        now: 'fetch failed',
        detail: `Could not check this URL. Error: ${result.error || 'Unknown error'}`,
        note: 'Manually verify the URL is accessible',
        source: result.url
      });
      continue;
    }
    
    if (result.status >= 400) {
      items.push({
        status: 'DEAD',
        headline: result.url,
        was: 'sitemap.xml entry',
        now: `HTTP ${result.status}`,
        detail: `This URL from the sitemap returns a ${result.status} error. The page no longer exists or is not accessible.`,
        note: 'Remove from sitemap or fix the page',
        source: result.url
      });
    } else if (result.redirectTarget) {
      items.push({
        status: 'REDIRECT',
        headline: result.url,
        was: 'sitemap.xml entry',
        now: `HTTP ${result.status} -> ${result.redirectTarget}`,
        detail: `This URL redirects to ${result.redirectTarget}. Sitemaps should list the final destination URL.`,
        note: `Update sitemap to ${result.redirectTarget}`,
        source: result.url
      });
    } else {
      items.push({
        status: 'OK',
        headline: result.url,
        was: 'sitemap.xml entry',
        now: `HTTP ${result.status}`,
        detail: `This URL is correctly listed in the sitemap and returns a ${result.status}. No issues found.`,
        note: 'No action needed',
        source: result.url
      });
    }
  }

  // Check for orphans
  for (const crawledUrl of crawledUrls) {
    if (!sitemapChecked.has(crawledUrl)) {
      items.push({
        status: 'ORPHAN',
        headline: crawledUrl,
        was: 'not in sitemap',
        now: 'HTTP 200 (found by crawling)',
        detail: `This page exists on the site but is not listed in the sitemap. Search engines may not discover it efficiently.`,
        note: 'Add to sitemap for better indexing',
        source: crawledUrl
      });
    }
  }

  endline();
  renderSummary(items, null);
  renderFindings(items);
  return items;
}

// Main execution
async function main() {
  const args = process.argv.slice(2);
  
  if (args.includes('--demo') || args.length === 0) {
    await runDemo();
    return;
  }
  
  const url = args[0];
  if (!url.startsWith('http://') && !url.startsWith('https://')) {
    console.error('Please provide a valid URL starting with http:// or https://');
    process.exit(1);
  }
  
  await run(url);
}

main().catch(console.error);
