#!/usr/bin/env node
// www.ammarimtiaz.com
// linkedin.com/in/ammarimtiaz
// github.com/4mmar1mtiaz

/**
 * SEO Audit Tool - Standalone Script
 * Audits any website for SEO issues, checking structure, metadata, and accessibility
 */

const fs = require('fs').promises;
const path = require('path');

// Configuration
const PITCH = 'Audits any website for SEO issues, checking structure, metadata, and accessibility';

const USAGE = [
  ['url', 'the site URL to audit'],
  ['-', 'read stdin'],
  ['--demo', 'see the output, spend nothing'],
  ['--help', 'show this help message']
];

// Color constants
const C = {
  red: '\x1b[31m',
  green: '\x1b[32m',
  amber: '\x1b[33m',
  teal: '\x1b[36m',
  reset: '\x1b[0m'
};

const STATUS = {
  CRITICAL: { glyph: '!', color: C.red, label: 'CRITICAL' },
  MAJOR: { glyph: '-', color: C.amber, label: 'MAJOR' },
  MINOR: { glyph: '?', color: C.teal, label: 'MINOR' },
  SCORE: { glyph: '*', color: C.green, label: 'SCORE' },
  SITE: { glyph: '+', color: C.green, label: 'SITE' },
  FAIL: { glyph: 'x', color: C.red, label: 'FAIL' }
};

const ITEM_NOUN = 'SEO issue';
const NOTE_LABEL = 'Fix';
const NO_SEARCH_NOTE = 'No search queries were made during this audit.';
const SUMMARY_NOTE = (items) => {
  const criticals = items.filter(i => i.status === 'CRITICAL').length;
  const majors = items.filter(i => i.status === 'MAJOR').length;
  return `${criticals} critical, ${majors} major issues found`;
};

// Demo data
const DEMO = [
  {
    status: 'CRITICAL',
    headline: 'example.com - No index meta tag on sitemap page',
    was: '<meta name="robots" content="noindex">',
    now: '<meta name="robots" content="index">',
    detail: 'Page /about is included in sitemap.xml but has a noindex directive. This sends conflicting signals to search engines, potentially causing the page to be dropped from the index entirely. The page receives organic traffic and should remain indexed.',
    note: 'Remove the noindex meta tag from the header or exclude the page from the sitemap.',
    source: 'https://example.com/about'
  },
  {
    status: 'CRITICAL',
    headline: 'example.com - Homepage returns 500 error',
    was: 'HTTP 500 Internal Server Error',
    now: 'HTTP 200 OK',
    detail: 'The root URL https://example.com/ returns a server error. This means search engines cannot crawl or index the most important page on the site. All ranking signals for the domain are being lost until this is resolved.',
    note: 'Check server logs for PHP errors or database connection issues. Temporarily enable maintenance mode if needed.',
    source: 'https://example.com/'
  },
  {
    status: 'MAJOR',
    headline: 'example.com - Duplicate title tag on blog posts',
    was: '<title>My Blog Post - Example</title> (appears on 3 pages)',
    now: 'Each page gets a unique title reflecting its content',
    detail: 'Three blog posts share the exact same title tag "My Blog Post - Example". Search engines see these as duplicate content and may choose only one to rank. This is wasting crawl budget and diluting the authority of each post.',
    note: 'Add the post title as a unique prefix to each page title, e.g., "10 SEO Tips - Example Blog".',
    source: 'https://example.com/blog/post-1, https://example.com/blog/post-2, https://example.com/blog/post-3'
  },
  {
    status: 'MAJOR',
    headline: 'example.com - Missing H1 heading on /contact',
    was: 'No H1 tag found in the HTML body',
    now: '<h1>Contact Us</h1>',
    detail: 'The /contact page has no H1 heading. This is both an accessibility issue for screen readers and a structural problem for search engines that use H1 as a primary content signal. Users navigating via headings will miss the main topic.',
    note: 'Add a descriptive H1 tag containing the primary keyword for the page, such as "Contact Our Sales Team".',
    source: 'https://example.com/contact'
  },
  {
    status: 'MINOR',
    headline: 'example.com - 15 images missing alt text on /products',
    was: '<img src="product.jpg"> (no alt attribute)',
    now: '<img src="product.jpg" alt="Blue cotton t-shirt, size medium">',
    detail: 'Fifteen product images on the /products page lack alt text. This means screen readers cannot describe the images to visually impaired users. It also means image search cannot index these products, missing potential traffic from Google Images.',
    note: 'Add descriptive alt text to each image that includes the product name and a key feature.',
    source: 'https://example.com/products'
  },
  {
    status: 'SCORE',
    headline: 'example.com - Page score: 70/100',
    was: '100',
    now: '70',
    detail: 'The page lost 30 points due to 2 critical issues (noindex in sitemap, 500 error) and 1 major issue (missing H1). The minimum score is 0, but this page still has room for improvement with the minor alt text issues.',
    note: 'Address critical and major issues first to recover the most points.',
    source: 'https://example.com/'
  }
];

// Utility functions
function line(text) {
  console.log(text);
}

function endline() {
  console.log('---');
}

function formatTime(ms) {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

// Simple HTTP request function (fallback if fetch not available)
async function simpleFetch(url) {
  const http = url.startsWith('https') ? require('https') : require('http');
  
  return new Promise((resolve, reject) => {
    const req = http.get(url, { timeout: 10000 }, (res) => {
      let data = '';
      res.on('data', (chunk) => data += chunk);
      res.on('end', () => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(data);
        } else {
          resolve(`STATUS: ${res.statusCode}`);
        }
      });
    });
    req.on('error', (err) => reject(err));
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Request timeout'));
    });
  });
}

// Map with concurrency limit
async function mapLimit(array, limit, fn) {
  const results = [];
  const executing = [];
  
  for (const [index, item] of array.entries()) {
    const p = Promise.resolve().then(() => fn(item, index));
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

// Build HTML output
function buildHTML({ items, pitch, source }) {
  const statusColors = {
    CRITICAL: { bg: '#dc3545', text: '#fff' },
    MAJOR: { bg: '#ffc107', text: '#000' },
    MINOR: { bg: '#17a2b8', text: '#fff' },
    SCORE: { bg: '#28a745', text: '#fff' },
    SITE: { bg: '#007bff', text: '#fff' },
    FAIL: { bg: '#dc3545', text: '#fff' }
  };
  
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>SEO Audit Report - ${source}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 900px; margin: 0 auto; padding: 20px; background: #f5f5f5; color: #333; }
    h1 { color: #333; border-bottom: 2px solid #007bff; padding-bottom: 10px; }
    .item { background: white; border-radius: 8px; padding: 16px; margin-bottom: 16px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); }
    .status-badge { display: inline-block; padding: 4px 8px; border-radius: 4px; font-weight: bold; font-size: 12px; text-transform: uppercase; margin-bottom: 8px; }
    .headline { font-size: 16px; font-weight: 600; margin-bottom: 8px; }
    .detail { font-size: 14px; line-height: 1.5; margin-bottom: 8px; color: #666; }
    .code-block { background: #f8f9fa; padding: 8px; border-radius: 4px; font-family: monospace; font-size: 13px; margin: 8px 0; }
    .note { background: #fff3cd; border-left: 4px solid #ffc107; padding: 8px 12px; margin: 8px 0; font-size: 13px; }
    .source { font-size: 12px; color: #999; margin-top: 8px; }
    .summary { background: #e8f5e9; border-radius: 8px; padding: 16px; margin-bottom: 16px; }
    .pitch { background: #e3f2fd; border-radius: 8px; padding: 12px; margin-bottom: 20px; font-size: 14px; }
  </style>
</head>
<body>
  <div class="pitch">${pitch}</div>
  <h1>SEO Audit Report: ${source}</h1>
  <div class="summary">
    <strong>Summary:</strong> ${SUMMARY_NOTE(items)}
  </div>
  ${items.map(item => {
    const colors = statusColors[item.status] || { bg: '#6c757d', text: '#fff' };
    return `<div class="item">
      <span class="status-badge" style="background: ${colors.bg}; color: ${colors.text}">${item.status}</span>
      <div class="headline">${item.headline}</div>
      <div class="detail">${item.detail}</div>
      ${item.was ? `<div class="code-block"><strong>Was:</strong> ${item.was}</div>` : ''}
      ${item.now ? `<div class="code-block"><strong>Now:</strong> ${item.now}</div>` : ''}
      ${item.note ? `<div class="note"><strong>${NOTE_LABEL}:</strong> ${item.note}</div>` : ''}
      ${item.source ? `<div class="source">Source: ${item.source}</div>` : ''}
    </div>`;
  }).join('\n')}
  <div class="pitch">${NO_SEARCH_NOTE}</div>
</body>
</html>`;
}

// Render findings to console
function renderFindings(items) {
  for (const item of items) {
    const status = STATUS[item.status];
    console.log(`${status.color}${status.glyph} ${status.label}${C.reset}: ${item.headline}`);
    console.log(`  ${item.detail}`);
    if (item.was) console.log(`  Was: ${item.was}`);
    if (item.now) console.log(`  Now: ${item.now}`);
    if (item.note) console.log(`  ${NOTE_LABEL}: ${item.note}`);
    if (item.source) console.log(`  Source: ${item.source}`);
    console.log();
  }
}

// Render summary
function renderSummary(items, filePath) {
  const criticals = items.filter(i => i.status === 'CRITICAL').length;
  const majors = items.filter(i => i.status === 'MAJOR').length;
  const minors = items.filter(i => i.status === 'MINOR').length;
  
  console.log(`${C.green}${STATUS.SITE.glyph} SUMMARY${C.reset}`);
  console.log(`  ${STATUS.CRITICAL.color}${criticals} Critical${C.reset}`);
  console.log(`  ${STATUS.MAJOR.color}${majors} Major${C.reset}`);
  console.log(`  ${STATUS.MINOR.color}${minors} Minor${C.reset}`);
  console.log(`  ${STATUS.SCORE.color}${items.filter(i => i.status === 'SCORE').length} Scores${C.reset}`);
  console.log(`  ${STATUS.SITE.color}${items.filter(i => i.status === 'SITE').length} Site-wide${C.reset}`);
  
  if (filePath) {
    console.log(`\n  HTML report saved to: ${filePath}`);
  }
}

// Main audit function
async function runAudit(input) {
  const urls = [];
  const items = [];
  const pageScores = [];
  
  console.log('Fetching sitemap.xml...');
  let sitemapUrls = [];
  
  try {
    const sitemapText = await simpleFetch(`${input}/sitemap.xml`);
    const sitemapMatch = sitemapText.match(/<loc>([^<]+)<\/loc>/g);
    if (sitemapMatch) {
      sitemapUrls = sitemapMatch.map(m => m.replace(/<\/?loc>/g, '')).slice(0, 40);
    }
  } catch (e) {
    items.push({
      status: 'FAIL',
      headline: `Failed to fetch sitemap from ${input}`,
      was: '',
      now: 'sitemap.xml content',
      detail: `Could not retrieve or parse the sitemap. Error: ${e.message}. Continuing with root URL only.`,
      note: 'Ensure sitemap.xml is accessible at the root of the domain.',
      source: `${input}/sitemap.xml`
    });
  }
  
  if (sitemapUrls.length === 0) {
    sitemapUrls.push(input);
  }
  
  const allUrls = [input, ...sitemapUrls.filter(u => u !== input)].slice(0, 40);
  console.log(`Fetching ${allUrls.length} pages...`);
  
  // Fetch all pages
  const pageContents = await mapLimit(allUrls, 6, async (url) => {
    try {
      const text = await simpleFetch(url);
      return { url, html: text, error: null };
    } catch (e) {
      return { url, html: '', error: e.message };
    }
  });
  
  // Analyze each page
  console.log('Analyzing pages...');
  for (const { url, html, error } of pageContents) {
    let deductions = 0;
    const pageItems = [];
    
    if (error) {
      pageItems.push({
        status: 'CRITICAL',
        headline: `${url} - Fetch failed`,
        was: `Error: ${error}`,
        now: 'Successful HTTP 200 response',
        detail: 'The page could not be retrieved. This prevents any further analysis. Search engines will also fail to crawl this page, meaning it won\'t appear in search results.',
        note: 'Check the URL is valid and the server is responding.',
        source: url
      });
      deductions += 10;
    } else {
      // Check if it's a non-2xx status
      const statusMatch = html.match(/^STATUS: (\d+)/);
      if (statusMatch) {
        pageItems.push({
          status: 'CRITICAL',
          headline: `${url} - HTTP ${statusMatch[1]} status code`,
          was: `HTTP ${statusMatch[1]}`,
          now: 'HTTP 200',
          detail: `The page returned a ${statusMatch[1]} status code. Search engines typically do not index pages with non-2xx status codes, which means this page is invisible to organic search.`,
          note: 'Ensure the page returns a 200 OK status code for successful requests.',
          source: url
        });
        deductions += 10;
      } else {
        // Check H1
        const h1Matches = html.match(/<h1[^>]*>/gi);
        if (!h1Matches || h1Matches.length === 0) {
          pageItems.push({
            status: 'MAJOR',
            headline: `${url} - Missing H1 heading`,
            was: 'No H1 tag found',
            now: '<h1>Page Title</h1>',
            detail: 'Every page should have exactly one H1 heading that describes the main topic. Without it, search engines and screen readers lack a clear content signal.',
            note: 'Add a single H1 tag containing the primary keyword for the page.',
            source: url
          });
          deductions += 5;
        } else if (h1Matches.length > 1) {
          pageItems.push({
            status: 'MAJOR',
            headline: `${url} - Multiple H1 headings (${h1Matches.length})`,
            was: `${h1Matches.length} H1 tags found`,
            now: 'Exactly 1 H1 tag',
            detail: 'Having multiple H1 tags dilutes the structural hierarchy of the page. Search engines may be confused about the primary topic.',
            note: 'Consolidate content under a single H1 and use H2-H6 for subsections.',
            source: url
          });
          deductions += 3;
        }
        
        // Check title
        const titleMatch = html.match(/<title>([^<]*)<\/title>/i);
        if (!titleMatch || !titleMatch[1].trim()) {
          pageItems.push({
            status: 'CRITICAL',
            headline: `${url} - Missing title tag`,
            was: 'No <title> found',
            now: '<title>Descriptive Page Title</title>',
            detail: 'The title tag is the most important SEO element. It appears in search results as the clickable headline. Without it, users see a URL instead.',
            note: 'Add a unique, descriptive title tag under 60 characters.',
            source: url
          });
          deductions += 10;
        }
        
        // Check meta description
        const metaDescMatch = html.match(/<meta[^>]*name=["']description["'][^>]*content=["']([^"']*)["'][^>]*>/i);
        if (!metaDescMatch || !metaDescMatch[1].trim()) {
          pageItems.push({
            status: 'MAJOR',
            headline: `${url} - Missing meta description`,
            was: 'No meta description found',
            now: '<meta name="description" content="A compelling 160-character summary">',
            detail: 'Meta descriptions appear under the title in search results. Well-written descriptions improve click-through rates by giving users a preview of the content.',
            note: 'Write a unique meta description for each page, under 160 characters.',
            source: url
          });
          deductions += 3;
        }
        
        // Check canonical
        const canonicalMatch = html.match(/<link[^>]*rel=["']canonical["'][^>]*href=["']([^"']*)["'][^>]*>/i);
        if (!canonicalMatch) {
          pageItems.push({
            status: 'MAJOR',
            headline: `${url} - Missing canonical tag`,
            was: 'No rel="canonical" found',
            now: `<link rel="canonical" href="${url}">`,
            detail: 'Canonical tags tell search engines which version of a URL is the preferred one. Without it, duplicate content issues can arise, especially with parameters or session IDs.',
            note: 'Add a self-referencing canonical tag pointing to the exact URL of the page.',
            source: url
          });
          deductions += 3;
        } else if (canonicalMatch[1] !== url && !canonicalMatch[1].endsWith('/' + url.split('/').pop())) {
          pageItems.push({
            status: 'MAJOR',
            headline: `${url} - Canonical URL does not match page URL`,
            was: canonicalMatch[1],
            now: url,
            detail: 'The canonical URL should point to the current page URL unless there is a deliberate consolidation of duplicate content. A mismatch can cause search engines to ignore the page entirely.',
            note: 'Update the canonical tag to point to the current page URL.',
            source: url
          });
          deductions += 3;
        }
        
        // Check images without alt
        const imgMatches = html.match(/<img[^>]*>/gi) || [];
        const noAltImages = imgMatches.filter(img => !img.match(/alt=/i));
        if (noAltImages.length > 0) {
          pageItems.push({
            status: 'MINOR',
            headline: `${url} - ${noAltImages.length} images missing alt text`,
            was: `${noAltImages.length} images without alt attributes`,
            now: 'All images have descriptive alt text',
            detail: 'Images without alt text are invisible to screen readers and image search. This affects both accessibility and potential traffic from Google Images. Alt text should describe the image content concisely.',
            note: 'Add alt text to each image describing its content or function.',
            source: url
          });
          deductions += Math.min(noAltImages.length, 5);
        }
        
        // Check internal links count
        const internalLinks = html.match(/<a[^>]*href=["']\/[^"']*["'][^>]*>/gi) || [];
        if (internalLinks.length < 5) {
          pageItems.push({
            status: 'MINOR',
            headline: `${url} - Only ${internalLinks.length} internal links`,
            was: `${internalLinks.length} internal links`,
            now: '15+ internal links to related content',
            detail: 'Internal links help distribute page authority and guide users to related content. Fewer than 5 internal links suggests the page may be an orphan or lacks content depth.',
            note: 'Add contextual internal links to other important pages on the site.',
            source: url
          });
          deductions += 2;
        }
        
        // Check word count
        const textContent = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        const wordCount = textContent.split(' ').length;
        if (wordCount < 300) {
          pageItems.push({
            status: 'MINOR',
            headline: `${url} - Thin content (${wordCount} words)`,
            was: `${wordCount} words`,
            now: '600+ words of substantive content',
            detail: 'Pages with fewer than 300 words are often considered thin content by search engines. They may not rank well for competitive queries and provide less value to users.',
            note: 'Expand the content to at least 600 words, focusing on user value rather than keyword stuffing.',
            source: url
          });
          deductions += 2;
        }
        
        // Check heading levels
        const headings = html.match(/<h([1-6])[^>]*>/gi) || [];
        const headingLevels = headings.map(h => parseInt(h.match(/<h([1-6])/i)[1]));
        for (let i = 1; i < headingLevels.length; i++) {
          if (headingLevels[i] - headingLevels[i-1] > 1) {
            pageItems.push({
              status: 'MAJOR',
              headline: `${url} - Skipped heading level (h${headingLevels[i-1]} to h${headingLevels[i]})`,
              was: `Heading levels: h${headingLevels.join(', h')}`,
              now: 'Sequential heading hierarchy without skipping levels',
              detail: 'Skipping heading levels (e.g., going from H2 to H4) creates a confusing structure for screen readers and search engines. Headings should follow a logical hierarchy.',
              note: 'Adjust heading levels to follow a sequential order (H1, H2, H3, etc.) without skipping.',
              source: url
            });
            deductions += 2;
            break;
          }
        }
        
        // Check HTTPS
        if (!url.startsWith('https://')) {
          pageItems.push({
            status: 'MAJOR',
            headline: `${url} - Not served over HTTPS`,
            was: `Protocol: ${url.split(':')[0]}`,
            now: 'https://',
            detail: 'Google uses HTTPS as a ranking signal, and modern browsers mark HTTP pages as "Not Secure". This can deter users from visiting and hurts trust signals.',
            note: 'Implement an SSL certificate and redirect all HTTP traffic to HTTPS.',
            source: url
          });
          deductions += 5;
        }
        
        // Check noindex on sitemap pages
        if (sitemapUrls.includes(url) && html.match(/<meta[^>]*name=["']robots["'][^>]*content=["'][^"']*noindex[^"']*["'][^>]*>/i)) {
          pageItems.push({
            status: 'CRITICAL',
            headline: `${url} - Noindex tag on sitemap page`,
            was: 'Page has noindex and is in sitemap.xml',
            now: 'Remove noindex or exclude from sitemap',
            detail: 'Including a noindex page in the sitemap sends conflicting signals to search engines. The page will not be indexed despite being submitted for crawling.',
            note: 'Either remove the noindex directive or remove the page from the sitemap.',
            source: url
          });
          deductions += 10;
        }
      }
    }
    
    const pageScore = Math.max(0, 100 - deductions);
    pageScores.push(pageScore);
    
    pageItems.push({
      status: 'SCORE',
      headline: `${url} - Page score: ${pageScore}/100`,
      was: '100',
      now: `${pageScore}`,
      detail: `The page lost ${100 - pageScore} points due to the issues identified above. The score is calculated as max(0, 100 - deductions). Address the highest deduction issues first for the biggest impact.`,
      note: 'Focus on critical and major issues first to recover the most points.',
      source: url
    });
    
    items.push(...pageItems);
  }
  
  // Add site-wide average score
  if (pageScores.length > 0) {
    const avgScore = Math.round(pageScores.reduce((a, b) => a + b, 0) / pageScores.length);
    items.push({
      status: 'SITE',
      headline: `${input} - Site average score: ${avgScore}/100`,
      was: '',
      now: '',
      detail: `Average score across ${pageScores.length} pages audited. This provides a high-level view of the site's SEO health. Scores below 70 indicate significant issues that need attention.`,
      note: 'Track this score over time to measure improvement.',
      source: input
    });
  }
  
  return items;
}

// Run demo
async function runDemo() {
  console.log('🔍 Running demo SEO audit...');
  await new Promise(r => setTimeout(r, 500));
  console.log('📄 Analyzing demo pages...');
  await new Promise(r => setTimeout(r, 500));
  console.log('✅ Demo complete');
  console.log();
  
  const html = buildHTML({ items: DEMO, pitch: PITCH, source: 'demo' });
  await fs.writeFile('./seo-audit-demo.html', html);
  renderFindings(DEMO);
  renderSummary(DEMO, './seo-audit-demo.html');
}

// Main function
async function main() {
  const args = process.argv.slice(2);
  
  // Show help
  if (args.includes('--help') || args.length === 0) {
    console.log(`\n${PITCH}\n`);
    console.log('Usage:');
    console.log('  node seo-audit.js <url>     Audit a website');
    console.log('  node seo-audit.js --demo    Run demo with sample data');
    console.log('  node seo-audit.js --help    Show this help message');
    console.log();
    return;
  }
  
  // Run demo
  if (args.includes('--demo')) {
    await runDemo();
    return;
  }
  
  // Get URL from arguments
  let url = args[0];
  
  // Add https:// if not present
  if (!url.startsWith('http://') && !url.startsWith('https://')) {
    url = 'https://' + url;
  }
  
  console.log(`\nStarting SEO audit for: ${url}\n`);
  console.log('This may take a few minutes...\n');
  
  try {
    const startTime = Date.now();
    const items = await runAudit(url);
    const duration = formatTime(Date.now() - startTime);
    
    // Save HTML report
    const html = buildHTML({ items, pitch: PITCH, source: url });
    const filename = `seo-audit-${url.replace(/[^a-zA-Z0-9]/g, '-')}.html`;
    await fs.writeFile(filename, html);
    
    // Display results
    console.log(`\nAudit completed in ${duration}\n`);
    renderFindings(items);
    renderSummary(items, `./${filename}`);
    
  } catch (error) {
    console.error('Error during audit:', error.message);
    process.exit(1);
  }
}

// Run the script
if (require.main === module) {
  main().catch(console.error);
}
