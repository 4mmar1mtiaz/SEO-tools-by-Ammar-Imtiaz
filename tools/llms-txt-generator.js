#!/usr/bin/env node
/*
  www.ammarimtiaz.com
  linkedin.com/in/ammarimtiaz
  github.com/4mmar1mtiaz
*/

// ─── Constants ───────────────────────────────────────────────────────────────

const PITCH = 'Analyzes a website and generates llms.txt and llms-full.txt files';
const USAGE = [
  ['<input>', 'URL or file path to analyze'],
  ['-', 'read content from stdin'],
  ['--demo', 'see sample output without making network calls'],
  ['--help', 'show this usage information']
];
const STATUS = {
  SECTION: { glyph: '>', color: null, label: 'section' },
  FILE: { glyph: '+', color: null, label: 'file' },
  LINK: { glyph: '*', color: null, label: 'link' },
  FETCH_FAIL: { glyph: '!', color: null, label: 'fetch fail' },
  FAIL: { glyph: 'x', color: null, label: 'error' }
};
const ITEM_NOUN = 'finding';
const NOTE_LABEL = 'Note';
const NO_SEARCH_NOTE = 'Analysis was performed on the available fetched content without additional search queries.';
const SUMMARY_NOTE = () => '';

// ─── Color Functions ─────────────────────────────────────────────────────────

function green(s) { return `\x1b[32m${s}\x1b[0m`; }
function amber(s) { return `\x1b[33m${s}\x1b[0m`; }
function red(s) { return `\x1b[31m${s}\x1b[0m`; }
function teal(s) { return `\x1b[36m${s}\x1b[0m`; }
function dim(s) { return `\x1b[2m${s}\x1b[0m`; }
function text(s) { return s; }

const C = { green, amber, red, teal, dim, text };

// Assign colors to statuses (after C is defined)
STATUS.SECTION.color = C.green;
STATUS.FILE.color = C.teal;
STATUS.LINK.color = C.amber;
STATUS.FETCH_FAIL.color = C.red;
STATUS.FAIL.color = C.red;

// ─── Demo Data ───────────────────────────────────────────────────────────────

const DEMO = [
  {
    status: 'SECTION',
    headline: 'Found 5 content sections in the sitemap',
    detail: 'Analyzed the sitemap structure and identified 5 distinct content areas: Docs, Product Features, API Reference, Guides, and About.',
    was: '',
    now: '',
    note: 'Each section will become a heading in the llms.txt file',
    source: 'https://example-software.dev/sitemap.xml'
  },
  {
    status: 'FILE',
    headline: 'llms.txt written to disk',
    detail: 'Created the main llms.txt file with 47 entries organized into 5 sections, including the site hierarchy overview.',
    was: '',
    now: '2.3 KB',
    note: 'File is ready for LLM consumption',
    source: './llms.txt'
  },
  {
    status: 'FILE',
    headline: 'llms-full.txt written to disk',
    detail: 'Created the full version with inline descriptions for all 47 entries, providing detailed context for each resource.',
    was: '',
    now: '15.7 KB',
    note: 'Includes all metadata and descriptions',
    source: './llms-full.txt'
  },
  {
    status: 'LINK',
    headline: 'Missing title tag on /docs/legacy',
    detail: 'The page at /docs/legacy did not have a <title> element in its HTML head.',
    was: '',
    now: 'No description',
    note: 'This resource may not be useful for LLM training without a title',
    source: 'https://example-software.dev/docs/legacy'
  },
  {
    status: 'FETCH_FAIL',
    headline: 'robots.txt returned 403 Forbidden',
    detail: 'Attempted to fetch https://example-software.dev/robots.txt but received an HTTP 403 response from the server, indicating access was denied.',
    was: '',
    now: '',
    note: 'Proceeded without robots.txt rules — no crawling restrictions were applied',
    source: 'https://example-software.dev/robots.txt'
  },
  {
    status: 'FAIL',
    headline: 'Failed to parse sitemap XML',
    detail: 'The sitemap at https://example-software.dev/sitemap.xml was malformed XML and could not be parsed by the XML parser. Falling back to crawling from root.',
    was: '',
    now: '',
    note: 'Used root page links instead of sitemap for discovery',
    source: 'https://example-software.dev/sitemap.xml'
  }
];

// ─── Helper Functions ────────────────────────────────────────────────────────

function bold(s) {
  return `\x1b[1m${s}\x1b[22m`;
}

function bar(i, total) {
  const width = 20;
  const filled = Math.round((i / total) * width);
  const empty = width - filled;
  return '[' + '='.repeat(filled) + ' '.repeat(empty) + ']';
}

function wrap(text, width) {
  const words = text.split(' ');
  const lines = [];
  let current = '';
  for (const word of words) {
    if ((current + word).length > width) {
      lines.push(current.trim());
      current = word + ' ';
    } else {
      current += word + ' ';
    }
  }
  if (current.trim()) lines.push(current.trim());
  return lines.join('\n');
}

function clip(text, n) {
  if (text.length <= n) return text;
  return text.slice(0, n - 3) + '...';
}

function pad(text, n) {
  return String(text).padEnd(n);
}

let currentLine = '';
function line(text) {
  // Clear current line and write new one
  if (currentLine.length > 0) {
    process.stdout.write('\r\x1b[K');
  }
  process.stdout.write(text);
  currentLine = text;
}

function endline() {
  if (currentLine.length > 0) {
    process.stdout.write('\n');
    currentLine = '';
  }
}

function out(text) {
  console.log(text);
}

function parseJSON(text) {
  // Try direct JSON.parse first
  try {
    return JSON.parse(text);
  } catch (e) {
    // Try to extract from markdown code block
    const blockMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (blockMatch) {
      try {
        return JSON.parse(blockMatch[1].trim());
      } catch (e2) {
        // fall through
      }
    }
  }

  // Try brace scanning: find first { to last }
  const firstBrace = text.indexOf('{');
  const lastBrace = text.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    try {
      return JSON.parse(text.slice(firstBrace, lastBrace + 1));
    } catch (e3) {
      throw new Error(`parseJSON failed after all attempts. Input was: ${clip(text, 200)}`);
    }
  }

  throw new Error(`parseJSON failed after all attempts. Input was: ${clip(text, 200)}`);
}

async function ask(prompt, { system, schema, search, maxTokens }) {
  const apiKey = process.env.ANTHROPIC_API_KEY || process.env.OPENAI_API_KEY || process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('No API key found. Set ANTHROPIC_API_KEY, OPENAI_API_KEY, or GEMINI_API_KEY environment variable.');
  }

  let provider, url, body;
  if (process.env.ANTHROPIC_API_KEY) {
    provider = 'Anthropic';
    url = 'https://api.anthropic.com/v1/messages';
    body = {
      model: 'claude-3-sonnet-20241022',
      max_tokens: maxTokens || 2000,
      messages: [
        { role: 'user', content: `${system ? system + '\n\n' : ''}${prompt}` }
      ]
    };
  } else if (process.env.OPENAI_API_KEY) {
    provider = 'OpenAI';
    url = 'https://api.openai.com/v1/chat/completions';
    body = {
      model: 'gpt-4o',
      max_tokens: maxTokens || 2000,
      messages: [
        { role: 'system', content: system || '' },
        { role: 'user', content: prompt }
      ]
    };
  } else {
    provider = 'Gemini';
    url = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent';
    body = {
      contents: [
        {
          parts: [
            { text: `${system ? system + '\n\n' : ''}${prompt}` }
          ]
        }
      ],
      generationConfig: {
        maxOutputTokens: maxTokens || 2000
      }
    };
  }

  const headers = {
    'Content-Type': 'application/json',
  };

  if (process.env.ANTHROPIC_API_KEY) {
    headers['x-api-key'] = apiKey;
    headers['anthropic-version'] = '2023-06-01';
  } else {
    // For OpenAI and Gemini, the key goes in the URL or Authorization header
    if (process.env.OPENAI_API_KEY) {
      headers['Authorization'] = `Bearer ${apiKey}`;
    } else {
      // Gemini uses key as query parameter
      url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
    }
  }

  const response = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body)
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => '');
    throw new Error(`${provider} API error ${response.status}: ${errorText}`);
  }

  const data = await response.json();

  // Extract text from provider-specific response format
  if (process.env.ANTHROPIC_API_KEY) {
    return data.content[0].text;
  } else if (process.env.OPENAI_API_KEY) {
    return data.choices[0].message.content;
  } else {
    // Gemini
    if (data.candidates && data.candidates[0] && data.candidates[0].content) {
      const parts = data.candidates[0].content.parts;
      return parts.map(p => p.text).join('');
    }
    throw new Error('Unexpected Gemini response format');
  }
}

async function mapLimit(items, limit, fn) {
  const results = [];
  const chunks = [];
  for (let i = 0; i < items.length; i += limit) {
    chunks.push(items.slice(i, i + limit));
  }

  for (const chunk of chunks) {
    const chunkResults = await Promise.all(chunk.map((item, idx) => {
      const globalIdx = results.length + idx;
      return fn(item, globalIdx).catch(err => ({ error: err, item }));
    }));
    results.push(...chunkResults);
  }

  return results;
}

function renderFindings(items) {
  const maxHeadlineLen = Math.max(...items.map(i => i.headline.length));

  items.forEach((item, idx) => {
    const status = STATUS[item.status] || STATUS.FAIL;
    const glyph = status.glyph;
    const colorFn = status.color || C.text;

    const headline = pad(item.headline, maxHeadlineLen);
    const line1 = ` ${colorFn(glyph)} ${bold(headline)}`;

    let detail = item.detail;
    if (item.was || item.now) {
      detail += ` (was: ${item.was || 'n/a'} → now: ${item.now || 'n/a'})`;
    }
    if (item.note) {
      detail += ` → ${item.note}`;
    }
    const wrappedDetail = wrap(detail, 72);
    const indent = '    ';
    const detailLines = wrappedDetail.split('\n').map(l => indent + C.dim(l)).join('\n');

    out(`\n${line1}`);
    out(detailLines);
    out(`${indent}${C.dim('source: ')}${item.source || '(none)'}`);
  });
}

function renderSummary(items, htmlPath) {
  const counts = {};
  items.forEach(item => {
    counts[item.status] = (counts[item.status] || 0) + 1;
  });

  out('\n' + bold('─'.repeat(40)));
  out(bold('Summary:'));
  out(`Total ${ITEM_NOUN}s: ${items.length}`);

  Object.keys(STATUS).forEach(key => {
    const count = counts[key] || 0;
    const statusInfo = STATUS[key];
    if (count > 0) {
      const colorFn = statusInfo.color || C.text;
      out(`  ${colorFn(statusInfo.glyph)} ${statusInfo.label}: ${count}`);
    }
  });

  out(`\n${NO_SEARCH_NOTE}`);

  if (htmlPath) {
    out(bold(`\nHTML report written to: ${htmlPath}`));
  }

  const note = SUMMARY_NOTE(items);
  if (note) {
    out(C.dim(note));
  }
}

function buildHTML({ subject, body }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>llms-txt-generator Report: ${subject}</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; max-width: 960px; margin: 2rem auto; padding: 0 1rem; color: #1a1a2e; }
  h1 { color: #16213e; border-bottom: 2px solid #0f3460; padding-bottom: 0.5rem; }
  h2 { color: #0f3460; margin-top: 2rem; }
  .item { background: #f8f9fa; border-left: 3px solid #0f3460; margin: 1rem 0; padding: 1rem; border-radius: 4px; }
  .item .headline { font-weight: bold; font-size: 1.1rem; }
  .item .detail { color: #495057; margin: 0.5rem 0; }
  .item .meta { font-size: 0.9rem; color: #6c757d; }
  .item .meta span { margin-right: 1rem; }
  .status { display: inline-block; padding: 0.2rem 0.6rem; border-radius: 3px; font-size: 0.8rem; font-weight: bold; }
  .status-SECTION { background: #d4edda; color: #155724; }
  .status-FILE { background: #cce5ff; color: #004085; }
  .status-LINK { background: #fff3cd; color: #856404; }
  .status-FETCH_FAIL { background: #f8d7da; color: #721c24; }
  .status-FAIL { background: #f8d7da; color: #721c24; }
  .source { font-family: monospace; font-size: 0.85rem; color: #6c757d; word-break: break-all; }
  hr { border: none; border-top: 1px solid #dee2e6; margin: 2rem 0; }
  .summary { background: #e9ecef; padding: 1rem; border-radius: 4px; }
  .summary h2 { margin-top: 0; }
</style>
</head>
<body>
<h1>llms-txt-generator Report</h1>
<p><strong>Subject:</strong> ${escapeHtml(subject)}</p>
<hr>
${body}
</body>
</html>`;
}

function escapeHtml(str) {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

async function fetchUrl(url) {
  const response = await fetch(url, {
    headers: { 'User-Agent': 'llms-txt-generator/1.0' },
    signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}: ${response.statusText}`);
  }
  return response.text();
}

function parseSitemap(xml) {
  const urls = [];
  const urlMatches = xml.match(/<loc[^>]*>([^<]+)<\/loc>/gi);
  if (urlMatches) {
    urlMatches.forEach(match => {
      const cleaned = match.replace(/<[^>]+>/g, '').trim();
      if (cleaned) urls.push(cleaned);
    });
  }
  // Also handle sitemap index
  const sitemapMatches = xml.match(/<loc[^>]*>([^<]+)<\/loc>/gi);
  if (sitemapMatches && urls.length === 0) {
    // Might be a sitemap index, return URLs to other sitemaps
    sitemapMatches.forEach(match => {
      const cleaned = match.replace(/<[^>]+>/g, '').trim();
      if (cleaned) urls.push(cleaned);
    });
  }
  return urls;
}

async function run(input, sourceName) {
  const items = [];
  
  // Determine if input is a URL or file path
  const isUrl = input.startsWith('http://') || input.startsWith('https://');
  
  let rootUrl = '';
  let rootHtml = '';
  
  if (isUrl) {
    rootUrl = input;
    // Ensure trailing slash for root
    if (!rootUrl.endsWith('/')) rootUrl += '/';
    
    line(`Fetching root from ${rootUrl}...`);
    try {
      rootHtml = await fetchUrl(rootUrl);
      items.push({
        status: 'SECTION',
        headline: 'Successfully fetched root page',
        detail: `Fetched ${rootUrl} and received ${rootHtml.length} bytes of HTML content.`,
        was: '',
        now: `${rootHtml.length} bytes`,
        note: 'Root page loaded successfully for analysis',
        source: rootUrl
      });
    } catch (err) {
      items.push({
        status: 'FETCH_FAIL',
        headline: 'Failed to fetch root page',
        detail: `Could not fetch ${rootUrl}: ${err.message}`,
        was: '',
        now: '',
        note: 'Continuing with input content only',
        source: rootUrl
      });
      rootHtml = input; // Use the input if root fetch fails
    }
  } else {
    // Input is a file path or stdin content
    rootUrl = sourceName || 'local-file';
    rootHtml = input;
    items.push({
      status: 'SECTION',
      headline: `Loaded content from ${rootUrl}`,
      detail: `Received ${input.length} bytes of input content for analysis.`,
      was: '',
      now: `${input.length} bytes`,
      note: 'Using provided content directly without fetching',
      source: rootUrl
    });
  }
  
  // Try to fetch sitemap and robots.txt if it's a URL
  let sitemapUrls = [];
  if (isUrl) {
    // Fetch robots.txt
    const robotsUrl = rootUrl.replace(/\/$/, '') + '/robots.txt';
    line('Fetching robots.txt...');
    try {
      await fetchUrl(robotsUrl);
      items.push({
        status: 'SECTION',
        headline: 'robots.txt accessible',
        detail: `Successfully fetched ${robotsUrl}`,
        was: '',
        now: '',
        note: 'Robots.txt is available for crawling rules',
        source: robotsUrl
      });
    } catch (err) {
      items.push({
        status: 'FETCH_FAIL',
        headline: 'robots.txt fetch failed',
        detail: `Could not fetch ${robotsUrl}: ${err.message}`,
        was: '',
        now: '',
        note: 'Proceeding without robots.txt crawling rules',
        source: robotsUrl
      });
    }
    
    // Fetch sitemap.xml
    const sitemapUrl = rootUrl.replace(/\/$/, '') + '/sitemap.xml';
    line('Fetching sitemap.xml...');
    try {
      const sitemapXml = await fetchUrl(sitemapUrl);
      sitemapUrls = parseSitemap(sitemapXml);
      items.push({
        status: 'SECTION',
        headline: `Found ${sitemapUrls.length} URLs in sitemap`,
        detail: `Parsed sitemap at ${sitemapUrl} and extracted ${sitemapUrls.length} URLs.`,
        was: '',
        now: `${sitemapUrls.length} URLs`,
        note: 'Sitemap provides page structure for analysis',
        source: sitemapUrl
      });
    } catch (err) {
      items.push({
        status: 'FETCH_FAIL',
        headline: 'Sitemap fetch or parse failed',
        detail: `Could not process sitemap from ${sitemapUrl}: ${err.message}`,
        was: '',
        now: '',
        note: 'Proceeding by crawling root page links',
        source: sitemapUrl
      });
    }
  }
  
  // If we have no URLs from sitemap, try to extract from root HTML
  if (sitemapUrls.length === 0 && rootHtml) {
    const linkRegex = /<a[^>]+href\s*=\s*["']([^"']+)["'][^>]*>/gi;
    let match;
    const links = new Set();
    while ((match = linkRegex.exec(rootHtml)) !== null) {
      let href = match[1];
      // Resolve relative URLs
      if (href.startsWith('/') && rootUrl) {
        href = rootUrl.replace(/\/$/, '') + href;
      } else if (href.startsWith('http')) {
        // already absolute
      } else if (rootUrl) {
        href = rootUrl.replace(/\/$/, '') + '/' + href;
      }
      if (href.startsWith('http')) {
        links.add(href);
      }
    }
    sitemapUrls = Array.from(links).slice(0, 30);
    items.push({
      status: 'SECTION',
      headline: `Extracted ${sitemapUrls.length} links from root page`,
      detail: `No valid sitemap found, extracted links from root page HTML.`,
      was: '',
      now: `${sitemapUrls.length} URLs`,
      note: 'Links from root page used for analysis',
      source: rootUrl
    });
  }
  
  // Limit to 30 URLs
  sitemapUrls = sitemapUrls.slice(0, 30);
  
  // Fetch each page's title and description
  const pageData = [];
  if (sitemapUrls.length > 0) {
    line(`Fetching ${sitemapUrls.length} pages (concurrency limit 6)...`);
    
    const fetchResults = await mapLimit(sitemapUrls, 6, async (url, index) => {
      line(`Fetching ${index + 1}/${sitemapUrls.length}: ${clip(url, 50)}`);
      try {
        const html = await fetchUrl(url);
        const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
        const descMatch = html.match(/<meta\s+name\s*=\s*["']description["'][^>]+content\s*=\s*["']([^"']+)["'][^>]*>/i) ||
                          html.match(/<meta\s+[^>]*name\s*=\s*["']description["'][^>]*>/i);
        const description = descMatch ? descMatch[1] : '';
        
        if (!titleMatch) {
          items.push({
            status: 'LINK',
            headline: `Missing title on ${clip(url, 60)}`,
            detail: `URL ${url} has no title tag in its HTML head.`,
            was: '',
            now: 'No title',
            note: 'Resources without titles may not be useful for LLM training',
            source: url
          });
        }
        if (!description) {
          items.push({
            status: 'LINK',
            headline: `Missing description on ${clip(url, 60)}`,
            detail: `URL ${url} has no meta description tag.`,
            was: '',
            now: 'No description',
            note: 'Descriptions provide important context for LLM use',
            source: url
          });
        }
        
        return { url, title: titleMatch ? titleMatch[1] : '', description, html };
      } catch (err) {
        items.push({
          status: 'FETCH_FAIL',
          headline: `Failed to fetch ${clip(url, 60)}`,
          detail: `Could not fetch ${url}: ${err.message}`,
          was: '',
          now: '',
          note: 'Skipping this page in analysis',
          source: url
        });
        return { url, title: '', description: '', html: '' };
      }
    });
    
    pageData.push(...fetchResults);
  }
  
  // Use ask() to group and describe
  line('Analyzing content with AI...');
  try {
    const systemPrompt = 'You are a website analyzer that creates structured summaries. Always respond with valid JSON.';
    const userPrompt = `Analyze the following website pages and organize them into logical sections (Docs, Product, Guides, About, etc.).
    Group related URLs together under appropriate headings.
    
    Pages found:
    ${pageData.map(p => `- ${p.url}: "${p.title}" (description: "${p.description ? clip(p.description, 100) : 'none'}")`).join('\n')}
    
    Respond with a JSON object following this schema:
    {
      "site_name": "Name of the site",
      "summary": "2-3 sentence summary of what this site offers",
      "sections": [
        {
          "heading": "Section name like Docs, Product, etc.",
          "links": [
            {
              "title": "Page title",
              "url": "Full URL",
              "note": "Brief description or context"
            }
          ]
        }
      ]
    }
    
    IMPORTANT: All URLs must be from the list provided above. Do not invent URLs.`;

    const aiResponse = await ask(userPrompt, {
      system: systemPrompt,
      schema: true,
      maxTokens: 8000
    });
    
    const aiData = parseJSON(aiResponse);
    
    if (aiData && aiData.site_name && aiData.sections) {
      // Build llms.txt
      let llmsTxt = `# ${aiData.site_name}\n\n> ${aiData.summary}\n\n`;
      let llmsFullTxt = `# ${aiData.site_name}\n\n> ${aiData.summary}\n\n`;
      
      aiData.sections.forEach(section => {
        llmsTxt += `## ${section.heading}\n`;
        llmsFullTxt += `## ${section.heading}\n`;
        
        section.links.forEach(link => {
          llmsTxt += `- [${link.title}](${link.url}): ${link.note}\n`;
          llmsFullTxt += `- [${link.title}](${link.url}): ${link.note}\n`;
          // Find description from pageData
          const pageInfo = pageData.find(p => p.url === link.url);
          if (pageInfo && pageInfo.description) {
            llmsFullTxt += `  > ${pageInfo.description}\n`;
          }
        });
        
        llmsTxt += '\n';
        llmsFullTxt += '\n';
        
        items.push({
          status: 'SECTION',
          headline: `${section.heading} section: ${section.links.length} links`,
          detail: `Organized ${section.links.length} URLs under the "${section.heading}" section for the llms.txt file.`,
          was: '',
          now: `${section.links.length} links`,
          note: '',
          source: rootUrl
        });
      });
      
      // Write files
      const { writeFile } = await import('fs/promises');
      
      await writeFile('./llms.txt', llmsTxt, 'utf8');
      items.push({
        status: 'FILE',
        headline: 'llms.txt written',
        detail: `Created llms.txt with ${aiData.sections.reduce((sum, s) => sum + s.links.length, 0)} entries across ${aiData.sections.length} sections.`,
        was: '',
        now: `${Buffer.byteLength(llmsTxt)} bytes`,
        note: 'Main llms.txt file is ready',
        source: './llms.txt'
      });
      
      await writeFile('./llms-full.txt', llmsFullTxt, 'utf8');
      items.push({
        status: 'FILE',
        headline: 'llms-full.txt written',
        detail: `Created llms-full.txt with inline descriptions for all ${aiData.sections.reduce((sum, s) => sum + s.links.length, 0)} entries.`,
        was: '',
        now: `${Buffer.byteLength(llmsFullTxt)} bytes`,
        note: 'Full version with descriptions is ready',
        source: './llms-full.txt'
      });
    } else {
      throw new Error('AI response missing required fields');
    }
  } catch (err) {
    items.push({
      status: 'FAIL',
      headline: 'AI analysis failed',
      detail: `Could not analyze content with AI: ${err.message}`,
      was: '',
      now: '',
      note: 'Results may be incomplete',
      source: 'ask() call'
    });
  }
  
  return items;
}

// ─── Entry Point ─────────────────────────────────────────────────────────────

async function main() {
  const args = process.argv.slice(2);
  
  if (args.includes('--help')) {
    out(`\n${bold('llms-txt-generator')} — ${PITCH}\n`);
    out(bold('Usage:'));
    USAGE.forEach(([arg, desc]) => {
      out(`  ${pad(arg, 10)} ${desc}`);
    });
    out('');
    return;
  }
  
  if (args.includes('--demo')) {
    endline();
    out(bold('\nRunning demo...\n'));
    renderFindings(DEMO);
    const htmlPath = './llms-txt-generator-demo.html';
    const { writeFile } = await import('fs/promises');
    const htmlBody = DEMO.map(item => {
      return `<div class="item">
        <div class="headline"><span class="status status-${item.status}">${STATUS[item.status].glyph} ${STATUS[item.status].label}</span> ${escapeHtml(item.headline)}</div>
        <div class="detail">${escapeHtml(item.detail)}</div>
        <div class="meta">
          <span>Was: ${escapeHtml(item.was || '—')}</span>
          <span>Now: ${escapeHtml(item.now || '—')}</span>
          ${item.note ? `<span>→ ${escapeHtml(item.note)}</span>` : ''}
        </div>
        <div class="source">${escapeHtml(item.source || '')}</div>
      </div>`;
    }).join('\n');
    const html = buildHTML({ subject: 'Demo Report', body: htmlBody });
    await writeFile(htmlPath, html, 'utf8');
    out('');
    renderSummary(DEMO, htmlPath);
    return;
  }
  
  let input = '';
  let sourceName = '';
  
  if (args[0] === '-') {
    // Read stdin
    sourceName = 'stdin';
    input = await new Promise((resolve) => {
      let data = '';
      process.stdin.setEncoding('utf8');
      process.stdin.on('data', chunk => data += chunk);
      process.stdin.on('end', () => resolve(data));
    });
  } else if (args[0]) {
    sourceName = args[0];
    input = args[0];
  } else {
    out('Error: No input specified. Use --help for usage.');
    process.exit(1);
  }
  
  endline();
  out(bold(`\nAnalyzing: ${sourceName}\n`));
  
  const items = await run(input, sourceName);
  
  endline();
  out(bold('\nAnalysis complete.\n'));
  renderFindings(items);
  
  // Build and write HTML report
  const { writeFile } = await import('fs/promises');
  const htmlBody = items.map(item => {
    return `<div class="item">
      <div class="headline"><span class="status status-${item.status}">${STATUS[item.status].glyph} ${STATUS[item.status].label}</span> ${escapeHtml(item.headline)}</div>
      <div class="detail">${escapeHtml(item.detail)}</div>
      <div class="meta">
        <span>Was: ${escapeHtml(item.was || '—')}</span>
        <span>Now: ${escapeHtml(item.now || '—')}</span>
        ${item.note ? `<span>→ ${escapeHtml(item.note)}</span>` : ''}
      </div>
      <div class="source">${escapeHtml(item.source || '')}</div>
    </div>`;
  }).join('\n');
  const html = buildHTML({ subject: sourceName, body: htmlBody });
  const htmlPath = `./llms-txt-generator-${Date.now()}.html`;
  await writeFile(htmlPath, html, 'utf8');
  out('');
  renderSummary(items, htmlPath);
}

main().catch(err => {
  console.error(`\n${C.red('Fatal error:')} ${err.message}`);
  process.exit(1);
});
