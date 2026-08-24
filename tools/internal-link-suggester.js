#!/usr/bin/env node

// www.ammarimtiaz.com
// linkedin.com/in/ammarimtiaz
// github.com/ammar1mtiaz

// ============================================================================
// COLOUR FUNCTIONS
// ============================================================================
const C = {
    green: (s) => `\x1b[32m${s}\x1b[39m`,
    amber: (s) => `\x1b[33m${s}\x1b[39m`,
    red: (s) => `\x1b[31m${s}\x1b[39m`,
    teal: (s) => `\x1b[36m${s}\x1b[39m`,
    dim: (s) => `\x1b[2m${s}\x1b[22m`,
    text: (s) => s,
};

// ============================================================================
// CONSTANTS
// ============================================================================
const PITCH = 'Suggests internal links to add between pages on your site.';
const USAGE = [
    ['<input>', 'a URL or path to an HTML file/folder'],
    ['-', 'read stdin (a list of URLs, one per line)'],
    ['--demo', 'see the output without spending money or making network calls'],
    ['--help', 'show this message'],
];
const STATUS = {
    STRONG: { glyph: '+', color: C.green, label: 'Strong   ' },
    POSSIBLE: { glyph: '?', color: C.amber, label: 'Possible ' },
    ORPHAN: { glyph: '-', color: C.dim, label: 'Orphan   ' },
    FAIL: { glyph: '!', color: C.red, label: 'Failed   ' },
};
const ITEM_NOUN = 'suggestion';
const NOTE_LABEL = 'Note';
const NO_SEARCH_NOTE =
    'Search is not performed; this tool reads your files directly.';
const SUMMARY_NOTE = (items) => {
    const strong = items.filter((i) => i.status === 'STRONG').length;
    const possible = items.filter((i) => i.status === 'POSSIBLE').length;
    if (strong + possible === 0) return 'No link suggestions found.';
    return `${strong} strong, ${possible} possible — review and add them one at a time.`;
};

// ============================================================================
// DEMO DATA (5 items, seven keys each)
// ============================================================================
const DEMO = [
    {
        status: 'STRONG',
        headline: 'Link from /services to /pricing',
        was: '',
        now: 'See our pricing plans',
        detail:
            'The /services page describes service tiers in detail but never links to the pricing page. A paragraph near the bottom says "choose the plan that fits your budget" but has no anchor to /pricing. Adding a link on that exact phrase gives the reader a direct path to convert.',
        note: 'Add anchor in the paragraph starting "Each plan includes..."',
        source: 'https://example.com/services',
    },
    {
        status: 'STRONG',
        headline: 'Link from /blog/remote-work to /careers',
        was: '',
        now: 'We are hiring remote developers',
        detail:
            'The blog post about remote-work benefits mentions the company culture twice but never links to the careers page. The phrase "we are hiring remote developers" already appears in the last paragraph and should carry a link to the careers section to capture interested applicants.',
        note: 'Phrase appears at line 142 of the article body',
        source: 'https://example.com/blog/remote-work',
    },
    {
        status: 'POSSIBLE',
        headline: 'Link from /about to /team',
        was: '',
        now: 'Meet our leadership team',
        detail:
            'The /about page describes company history and mission but does not link to the individual team member profiles under /team. There is a section titled "Leadership" with names listed as plain text; adding a link on that section header could improve discoverability of the bios.',
        note: 'Section header is h2 with id "leadership"',
        source: 'https://example.com/about',
    },
    {
        status: 'ORPHAN',
        headline: '/case-studies has no incoming internal links',
        was: '',
        now: '',
        detail:
            'The case-studies page is not referenced from any other page in the crawl. It contains valuable conversion proof points. At least one strong call-to-action, such as "Read our case studies", should appear on the homepage and on the /services page.',
        note: 'Add a section to the homepage featuring recent case studies',
        source: 'https://example.com/case-studies',
    },
    {
        status: 'FAIL',
        headline: 'Could not fetch /obsolete-page',
        was: '',
        now: '',
        detail:
            'The URL returned HTTP 404. No content was retrieved. The page may have been removed or the link may be stale. Consider removing any references to it and redirecting visitors to the nearest relevant page.',
        note: '',
        source: 'https://example.com/obsolete-page',
    },
];

// ============================================================================
// UTILITY FUNCTIONS
// ============================================================================

function bold(text) {
    return `\x1b[1m${text}\x1b[22m`;
}

function bar(i, total) {
    const width = 20;
    const filled = Math.round((i / total) * width);
    const empty = width - filled;
    return `[${'='.repeat(filled)}${' '.repeat(empty)}] ${i}/${total}`;
}

function wrap(text, width) {
    if (!text) return '';
    const words = text.split(/\s+/);
    const lines = [];
    let line = '';
    for (const w of words) {
        if ((line + ' ' + w).trim().length > width) {
            lines.push(line.trim());
            line = w;
        } else {
            line = (line + ' ' + w).trim();
        }
    }
    if (line) lines.push(line);
    return lines.join('\n');
}

function clip(text, n) {
    if (!text || text.length <= n) return text || '';
    return text.slice(0, n) + '…';
}

function pad(text, n) {
    const s = String(text);
    return s + ' '.repeat(Math.max(0, n - s.length));
}

// ============================================================================
// PROGRESS LINE
// ============================================================================
let _lastLineLength = 0;

function line(text) {
    const clean = text.replace(/\x1b\[[0-9;]*m/g, '');
    const len = clean.length;
    const padLen = Math.max(0, _lastLineLength - len);
    process.stdout.write('\r' + text + ' '.repeat(padLen));
    _lastLineLength = len;
}

function endline() {
    process.stdout.write('\n');
    _lastLineLength = 0;
}

function out(text) {
    console.log(text);
}

// ============================================================================
// parseJSON — with fenced block and brace scan fallbacks
// ============================================================================
function parseJSON(text) {
    if (!text || typeof text !== 'string') throw new Error('No text to parse');

    // try direct
    try {
        return JSON.parse(text);
    } catch {
        // try fenced block
        const blockMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/);
        if (blockMatch) {
            try {
                return JSON.parse(blockMatch[1].trim());
            } catch {
                // fall through
            }
        }

        // try brace scan: find the first { and last }
        const firstBrace = text.indexOf('{');
        const lastBrace = text.lastIndexOf('}');
        if (firstBrace !== -1 && lastBrace > firstBrace) {
            try {
                return JSON.parse(text.slice(firstBrace, lastBrace + 1));
            } catch {
                // fall through
            }
        }

        throw new Error('parseJSON: all fallbacks exhausted');
    }
}

// ============================================================================
// mapLimit
// ============================================================================
async function mapLimit(items, limit, fn) {
    const results = new Array(items.length);
    const running = [];
    let i = 0;

    async function worker(idx) {
        results[idx] = await fn(items[idx], idx);
    }

    while (i < items.length) {
        while (running.length < limit && i < items.length) {
            const p = worker(i).finally(() => {
                const pos = running.indexOf(p);
                if (pos > -1) running.splice(pos, 1);
            });
            running.push(p);
            i++;
        }
        if (running.length > 0) {
            await Promise.race(running);
        }
    }
    await Promise.all(running);
    return results;
}

// ============================================================================
// ask — one model call
// ============================================================================
async function ask(endpoint, { system, prompt, schema, search, maxTokens }) {
    const anthropicKey = process.env.ANTHROPIC_API_KEY;
    const openaiKey = process.env.OPENAI_API_KEY;
    const geminiKey = process.env.GEMINI_API_KEY;

    let provider, apiKey, apiUrl, body;
    const maxT = maxTokens || 4096;

    if (anthropicKey) {
        provider = 'Anthropic';
        apiKey = anthropicKey;
        apiUrl = 'https://api.anthropic.com/v1/messages';
        body = {
            model: 'claude-sonnet-4-20250514',
            max_tokens: maxT,
            system: system || '',
            messages: [{ role: 'user', content: prompt }],
        };
    } else if (openaiKey) {
        provider = 'OpenAI';
        apiKey = openaiKey;
        apiUrl = 'https://api.openai.com/v1/chat/completions';
        body = {
            model: 'gpt-4o',
            max_tokens: maxT,
            messages: [
                { role: 'system', content: system || '' },
                { role: 'user', content: prompt },
            ],
        };
    } else if (geminiKey) {
        provider = 'Gemini';
        apiKey = geminiKey;
        apiUrl =
            'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent';
        body = {
            contents: [
                { role: 'user', parts: [{ text: prompt }] },
            ],
            generationConfig: { maxOutputTokens: maxT },
        };
    } else {
        throw new Error(
            'No API key found. Set ANTHROPIC_API_KEY, OPENAI_API_KEY, or GEMINI_API_KEY.'
        );
    }

    const headers = {
        'Content-Type': 'application/json',
    };

    if (anthropicKey) {
        headers['x-api-key'] = apiKey;
        headers['anthropic-version'] = '2023-06-01';
    } else if (openaiKey) {
        headers['Authorization'] = `Bearer ${apiKey}`;
    } else if (geminiKey) {
        // Gemini uses query param; arm later
    }

    let finalUrl = apiUrl;
    let bodyStr = JSON.stringify(body);

    if (geminiKey) {
        finalUrl = `${apiUrl}?key=${apiKey}`;
    }

    const response = await fetch(finalUrl, {
        method: 'POST',
        headers,
        body: bodyStr,
    });

    if (!response.ok) {
        const errText = await response.text();
        throw new Error(`API error ${response.status}: ${errText}`);
    }

    const json = await response.json();

    // Extract text from each provider's response shape
    if (anthropicKey) {
        const content = json.content;
        if (Array.isArray(content)) {
            const texts = content
                .filter((c) => c.type === 'text')
                .map((c) => c.text);
            return texts.join('\n');
        }
        return json.content?.[0]?.text || '';
    } else if (openaiKey) {
        return json.choices?.[0]?.message?.content || '';
    } else if (geminiKey) {
        return (
            json.candidates?.[0]?.content?.parts
                ?.map((p) => p.text)
                .join('\n') || ''
        );
    }

    return '';
}

// ============================================================================
// renderFindings — print items to terminal
// ============================================================================
function renderFindings(items) {
    const termWidth = process.stdout.columns || 80;

    for (const item of items) {
        const statusDef = STATUS[item.status];
        const glyph = statusDef ? statusDef.glyph : '?';
        const color = statusDef ? statusDef.color : C.text;
        const label = statusDef ? statusDef.label : 'Unknown ';

        out('');
        out(color(`${glyph} ${label} ${item.headline}`));
        if (item.was) {
            out(C.dim(`  was: ${clip(item.was, termWidth - 8)}`));
        }
        if (item.now) {
            out(C.teal(`  now: ${clip(item.now, termWidth - 8)}`));
        }
        if (item.detail) {
            out(
                wrap(item.detail, termWidth - 4)
                    .split('\n')
                    .map((l) => `    ${l}`)
                    .join('\n')
            );
        }
        if (item.note) {
            out(C.dim(`    → ${item.note}`));
        }
        if (item.source) {
            out(C.dim(`    source: ${item.source}`));
        }
    }
}

// ============================================================================
// renderSummary
// ============================================================================
function renderSummary(items, htmlPath) {
    out('');
    out(bold('Summary'));
    const counts = {};
    for (const s of Object.keys(STATUS)) counts[s] = 0;
    for (const item of items) {
        if (counts[item.status] !== undefined) counts[item.status]++;
        else counts.FAIL = (counts.FAIL || 0) + 1;
    }
    for (const [key, def] of Object.entries(STATUS)) {
        const c = counts[key] || 0;
        if (c > 0) {
            out(`  ${def.color(def.glyph + ' ' + def.label.trim())}: ${c}`);
        }
    }
    const note = SUMMARY_NOTE(items);
    if (note) out(`  ${C.dim(note)}`);
    if (htmlPath) {
        out(`  ${C.green('HTML report:')} ${htmlPath}`);
    }
}

// ============================================================================
// buildHTML
// ============================================================================
function buildHTML({ subject, body }) {
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1.0">
<title>${subject}</title>
<style>
body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:900px;margin:2rem auto;padding:0 1rem;background:#fafafa;color:#1a1a1a;line-height:1.5}
h1{font-size:1.8rem;margin-bottom:.25rem;color:#222;border-bottom:2px solid #ddd;padding-bottom:.5rem}
h2{font-size:1.3rem;margin-top:2rem;color:#333}
.item{border:1px solid #e0e0e0;border-radius:8px;padding:1rem 1.2rem;margin:1rem 0;background:#fff}
.item.strong{border-left:4px solid #2e7d32}
.item.possible{border-left:4px solid #f9a825}
.item.orphan{border-left:4px solid #9e9e9e}
.item.fail{border-left:4px solid #c62828}
.label{font-weight:600;font-size:.85rem;text-transform:uppercase;letter-spacing:.04em;margin-bottom:.3rem}
.label.strong{color:#2e7d32}
.label.possible{color:#f9a825}
.label.orphan{color:#9e9e9e}
.label.fail{color:#c62828}
.headline{font-size:1.1rem;font-weight:600;margin:.2rem 0}
.meta{font-size:.9rem;color:#666;margin:.2rem 0}
.detail{margin:.5rem 0;color:#333}
.note{font-style:italic;color:#888;margin:.2rem 0;border-left:3px solid #ddd;padding-left:.6rem}
.source{font-size:.8rem;color:#aaa;margin:.2rem 0;word-break:break-all}
.was{color:#c62828;font-size:.85rem}
.now{color:#2e7d32;font-size:.85rem}
.footer{margin-top:2rem;padding-top:1rem;border-top:1px solid #ddd;font-size:.85rem;color:#888}
</style>
</head>
<body>
<h1>${subject}</h1>
<div class="footer">${new Date().toISOString().slice(0, 10)}</div>
${body}
</body>
</html>`;
}

// ============================================================================
// runDemo
// ============================================================================
async function runDemo(writeHTML) {
    const total = DEMO.length;
    for (let i = 0; i < total; i++) {
        line(`  ${C.dim('demo')} ${bar(i + 1, total)}`);
        await new Promise((r) => setTimeout(r, 100));
    }
    endline();
    renderFindings(DEMO);

    if (writeHTML) {
        const itemsHtml = DEMO.map((item) => {
            const s = STATUS[item.status];
            const cls = item.status.toLowerCase();
            const glyph = s ? s.glyph : '?';
            const label = s ? s.label.trim() : 'Unknown';
            const wasHtml = item.was
                ? `<div class="was">was: ${item.was}</div>`
                : '';
            const nowHtml = item.now
                ? `<div class="now">now: ${item.now}</div>`
                : '';
            const noteHtml = item.note
                ? `<div class="note">→ ${item.note}</div>`
                : '';
            const sourceHtml = item.source
                ? `<div class="source">source: ${item.source}</div>`
                : '';
            return `<div class="item ${cls}">
<div class="label ${cls}">${glyph} ${label}</div>
<div class="headline">${item.headline}</div>
${wasHtml}${nowHtml}
<div class="detail">${item.detail.replace(/</g, '&lt;')}</div>
${noteHtml}${sourceHtml}
</div>`;
        }).join('\n');
        const html = buildHTML({
            subject: 'Internal Link Suggester — Demo',
            body: itemsHtml,
        });
        const fs = require('fs');
        const path = './internal-link-suggester-demo.html';
        fs.writeFileSync(path, html, 'utf-8');
        renderSummary(DEMO, path);
        out('');
        out(C.green(`Demo HTML written to ${path}`));
    } else {
        renderSummary(DEMO, null);
    }
}

// ============================================================================
// FETCH / READ HELPERS
// ============================================================================
const https = require('https');
const http = require('http');
const fs = require('fs');
const pathMod = require('path');

function fetchURL(url) {
    return new Promise((resolve, reject) => {
        const mod = url.startsWith('https') ? https : http;
        mod.get(url, { timeout: 15000 }, (res) => {
            let data = '';
            res.on('data', (chunk) => (data += chunk.toString()));
            res.on('end', () => {
                if (res.statusCode >= 400) {
                    reject(new Error(`HTTP ${res.statusCode} for ${url}`));
                } else {
                    resolve({ url, html: data, status: res.statusCode });
                }
            });
        }).on('error', reject);
    });
}

function readFileOrFolder(input) {
    try {
        const stat = fs.statSync(input);
        if (stat.isDirectory()) {
            const files = fs
                .readdirSync(input)
                .filter((f) => f.endsWith('.html') || f.endsWith('.htm'))
                .map((f) => pathMod.join(input, f));
            return files.map((f) => ({
                url: f,
                html: fs.readFileSync(f, 'utf-8'),
                status: 200,
            }));
        } else {
            return [
                {
                    url: input,
                    html: fs.readFileSync(input, 'utf-8'),
                    status: 200,
                },
            ];
        }
    } catch {
        return null;
    }
}

// ============================================================================
// PAGE PARSING HELPERS
// ============================================================================
function extractInfo(page) {
    const html = page.html;
    const titleMatch = html.match(/<title[^>]*>([^<]*)<\/title>/i);
    const title = titleMatch ? titleMatch[1].trim() : '';
    const h1Match = html.match(/<h1[^>]*>([^<]*)<\/h1>/i);
    const h1 = h1Match ? h1Match[1].trim() : '';
    // extract text roughly
    const text = html
        .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    const first400 = text.split(/\s+/).slice(0, 400).join(' ');
    // internal links
    const links = [];
    const linkRe = /<a\s[^>]*href\s*=\s*["']([^"']*)["'][^>]*>/gi;
    let m;
    while ((m = linkRe.exec(html)) !== null) {
        const href = m[1].trim();
        if (
            href &&
            !href.startsWith('http') &&
            !href.startsWith('//') &&
            !href.startsWith('#') &&
            !href.startsWith('mailto:') &&
            !href.startsWith('tel:')
        ) {
            links.push(href);
        }
        // also absolute internal
        if (href && href.startsWith(page.url.split('/').slice(0, 3).join('/'))) {
            links.push(href);
        }
    }
    return {
        url: page.url,
        title,
        h1,
        first400,
        links: [...new Set(links)],
        status: page.status,
    };
}

// ============================================================================
// run — main logic
// ============================================================================
async function run(input, sourceName) {
    const pages = [];

    // 1. Gather pages (up to 40)
    line(`  ${C.dim('gathering pages...')}`);

    if (input.match(/^https?:\/\//)) {
        // single URL
        try {
            const page = await fetchURL(input);
            pages.push(page);
        } catch (e) {
            return [
                {
                    status: 'FAIL',
                    headline: `Could not fetch ${input}`,
                    was: '',
                    now: '',
                    detail: e.message,
                    note: '',
                    source: input,
                },
            ];
        }
        // try to discover more from links (simplified: follow same-domain)
        const domain = new URL(input).origin;
        const info = extractInfo(pages[0]);
        const linkUrls = info.links
            .filter((l) => !l.startsWith('/'))
            .map((l) => {
                if (l.startsWith('http')) return l;
                return domain + (l.startsWith('/') ? l : '/' + l);
            })
            .filter((l) => l.startsWith(domain));
        const uniqueLinks = [...new Set(linkUrls)].slice(0, 39);
        const toFetch = uniqueLinks;
        const fetched = [];
        line(
            `  ${C.dim('fetching')} ${toFetch.length} more pages (up to 39)...`
        );
        try {
            const results = await mapLimit(toFetch, 6, async (url, idx) => {
                line(
                    `  ${C.dim('fetching')} ${bar(idx + 1, toFetch.length)}`
                );
                try {
                    return await fetchURL(url);
                } catch (e) {
                    return {
                        url,
                        html: '',
                        status: 404,
                        error: e.message,
                    };
                }
            });
            for (const r of results) {
                if (r.html || r.status === 404) fetched.push(r);
            }
        } catch (e) {
            // partial ok
        }
        pages.push(...fetched);
    } else if (
        input === '-' ||
        input === '/dev/stdin' ||
        (process.stdin.isTTY === false && input === undefined)
    ) {
        // stdin
        const stdin = fs.readFileSync('/dev/stdin', 'utf-8');
        const urls = stdin
            .split('\n')
            .map((l) => l.trim())
            .filter((l) => l && l.startsWith('http'));
        if (urls.length === 0) {
            return [
                {
                    status: 'FAIL',
                    headline: 'No valid URLs found on stdin',
                    was: '',
                    now: '',
                    detail: 'Expected one URL per line starting with http',
                    note: '',
                    source: 'stdin',
                },
            ];
        }
        const limited = urls.slice(0, 40);
        const results = await mapLimit(limited, 6, async (url, idx) => {
            line(`  ${C.dim('fetching')} ${bar(idx + 1, limited.length)}`);
            try {
                return await fetchURL(url);
            } catch (e) {
                return { url, html: '', status: 404, error: e.message };
            }
        });
        pages.push(...results);
    } else {
        // file or folder
        const read = readFileOrFolder(input);
        if (!read) {
            return [
                {
                    status: 'FAIL',
                    headline: `Cannot read ${input}`,
                    was: '',
                    now: '',
                    detail: 'Not a readable file or directory',
                    note: '',
                    source: input,
                },
            ];
        }
        pages.push(...read.slice(0, 40));
    }

    endline();
    line(`  ${C.dim('parsing pages...')}`);
    const infos = pages
        .filter((p) => p.html || p.status === 200)
        .map((p) => extractInfo(p));
    endline();

    if (infos.length === 0) {
        return [
            {
                status: 'FAIL',
                headline: 'No pages could be loaded',
                was: '',
                now: '',
                detail: 'All fetches or reads returned empty or errored',
                note: '',
                source: sourceName || input,
            },
        ];
    }

    // 2. Build prompt for ask()
    const pageSummaries = infos.map(
        (p) =>
            `URL: ${p.url}\nTITLE: ${p.title}\nH1: ${p.h1}\nFIRST_400: ${p.first400.slice(0, 600)}\nINTERNAL_LINKS: ${p.links.join(', ')}`
    );
    const systemMsg =
        'You are an SEO consultant that suggests internal links. Return ONLY valid JSON.';
    const userPrompt = `Given these ${infos.length} pages from the same site, suggest internal links to add. Each suggestion must link from a page you have to another page you have. The anchor_text must already appear verbatim in the from page's first 400 words. Return JSON: { "suggestions": [ { "from_url": "...", "to_url": "...", "anchor_text": "...", "reason": "...", "confidence": "strong|possible" } ] }`;

    line(`  ${C.dim('asking AI for suggestions...')}`);
    let suggestions = [];
    try {
        const text = await ask('', {
            system: systemMsg,
            prompt: userPrompt,
            schema: true,
            search: false,
            maxTokens: 10000,
        });
        const data = parseJSON(text);
        suggestions = data.suggestions || [];
    } catch (e) {
        // one fail item
        endline();
        const items = [];
        for (const info of infos) {
            const hasIncoming = infos.some(
                (other) =>
                    other.url !== info.url &&
                    other.links.some((l) => info.url.endsWith(l) || l.endsWith(info.url))
            );
            if (!hasIncoming) {
                items.push({
                    status: 'ORPHAN',
                    headline: `${info.url} has no incoming internal links`,
                    was: '',
                    now: '',
                    detail: 'No other page on the site links to this page.',
                    note: 'Consider adding contextual links from related content.',
                    source: info.url,
                });
            }
        }
        items.push({
            status: 'FAIL',
            headline: 'AI suggestion step failed',
            was: '',
            now: '',
            detail: e.message,
            note: '',
            source: 'ask() call',
        });
        return items.length > 0
            ? items
            : [
                  {
                      status: 'FAIL',
                      headline: 'No pages loaded',
                      was: '',
                      now: '',
                      detail: 'Zero pages could be processed.',
                      note: '',
                      source: input,
                  },
              ];
    }
    endline();

    // 3. Filter suggestions
    const validUrls = new Set(infos.map((p) => p.url));
    const pageByUrl = {};
    for (const p of infos) pageByUrl[p.url] = p;

    let droppedExisting = 0;
    let droppedSame = 0;
    let droppedAnchor = 0;

    const filtered = suggestions.filter((s) => {
        // must be valid URLs we have
        if (!validUrls.has(s.from_url) || !validUrls.has(s.to_url)) return false;
        // must not link to self
        if (s.from_url === s.to_url) {
            droppedSame++;
            return false;
        }
        // anchor must appear in from page's first400
        const fromPage = pageByUrl[s.from_url];
        if (!fromPage) return false;
        if (!fromPage.first400.toLowerCase().includes(s.anchor_text.toLowerCase())) {
            droppedAnchor++;
            return false;
        }
        // must not already exist
        if (fromPage.links.some((l) => s.to_url.endsWith(l) || l.endsWith(s.to_url))) {
            droppedExisting++;
            return false;
        }
        return true;
    });

    line(
        `  ${C.dim('filtered')} — dropped ${droppedExisting} existing, ${droppedSame} self-links, ${droppedAnchor} missing anchors`
    );
    endline();

    // 4. Build items
    const items = [];
    for (const s of filtered) {
        const statusKey = s.confidence === 'strong' ? 'STRONG' : 'POSSIBLE';
        const fromInfo = pageByUrl[s.from_url];
        // find where anchor sits
        const idx = fromInfo.first400
            .toLowerCase()
            .indexOf(s.anchor_text.toLowerCase());
        const note =
            idx >= 0
                ? `Appears at character ${idx} in "${fromInfo.title}"`
                : '';
        items.push({
            status: statusKey,
            headline: `Link from ${s.from_url} to ${s.to_url}`,
            was: '',
            now: s.anchor_text,
            detail: s.reason || 'Suggested by AI analysis.',
            note,
            source: s.from_url,
        });
    }

    // 5. Orphans: pages that nothing links to
    for (const info of infos) {
        const hasIncoming = infos.some(
            (other) =>
                other.url !== info.url &&
                other.links.some(
                    (l) => info.url.endsWith(l) || l.endsWith(info.url)
                )
        );
        if (!hasIncoming) {
            items.push({
                status: 'ORPHAN',
                headline: `${info.url} has no incoming internal links`,
                was: '',
                now: '',
                detail: 'No other page on this site links to it.',
                note: 'Add contextual links from related content.',
                source: info.url,
            });
        }
    }

    return items;
}

// ============================================================================
// ENTRY POINT
// ============================================================================
async function main() {
    const args = process.argv.slice(2);

    if (args.includes('--help') || args.includes('-h')) {
        out('');
        out(bold(PITCH));
        out('');
        out(bold('Usage:'));
        for (const [arg, desc] of USAGE) {
            out(`  ${pad(arg, 24)} ${desc}`);
        }
        out('');
        out('Environment variables (set one):');
        out('  ANTHROPIC_API_KEY    Uses Claude Sonnet');
        out('  OPENAI_API_KEY       Uses GPT-4o');
        out('  GEMINI_API_KEY       Uses Gemini 2.0 Flash');
        process.exit(0);
    }

    if (args.includes('--demo')) {
        const writeHtml = !args.includes('--no-html');
        await runDemo(writeHtml);
        process.exit(0);
    }

    const input = args[0];
    if (!input) {
        // check stdin
        try {
            const stat = fs.fstatSync(0);
            if (stat.isFIFO() || stat.isCharacterDevice()) {
                // read stdin
            } else {
                out(C.red('Error: provide a URL, file path, - for stdin, or --demo'));
                process.exit(1);
            }
        } catch {
            out(C.red('Error: provide a URL, file path, - for stdin, or --demo'));
            process.exit(1);
        }
    }

    const sourceName = input || 'stdin';
    let items;
    try {
        items = await run(input, sourceName);
    } catch (e) {
        items = [
            {
                status: 'FAIL',
                headline: 'Unexpected error',
                was: '',
                now: '',
                detail: e.message,
                note: '',
                source: sourceName,
            },
        ];
    }

    renderFindings(items);

    // Write HTML report
    const itemsHtml = items
        .map((item) => {
            const s = STATUS[item.status];
            const cls = item.status.toLowerCase();
            const glyph = s ? s.glyph : '?';
            const label = s ? s.label.trim() : 'Unknown';
            const wasHtml = item.was
                ? `<div class="was">was: ${item.was}</div>`
                : '';
            const nowHtml = item.now
                ? `<div class="now">now: ${item.now}</div>`
                : '';
            const noteHtml = item.note
                ? `<div class="note">→ ${item.note}</div>`
                : '';
            const sourceHtml = item.source
                ? `<div class="source">source: ${item.source}</div>`
                : '';
            return `<div class="item ${cls}">
<div class="label ${cls}">${glyph} ${label}</div>
<div class="headline">${item.headline}</div>
${wasHtml}${nowHtml}
<div class="detail">${item.detail.replace(/</g, '&lt;')}</div>
${noteHtml}${sourceHtml}
</div>`;
        })
        .join('\n');

    const html = buildHTML({
        subject: 'Internal Link Suggester — Report',
        body: itemsHtml,
    });
    const reportPath = './internal-link-suggester-report.html';
    fs.writeFileSync(reportPath, html, 'utf-8');
    renderSummary(items, reportPath);
    out('');
    out(C.green(`HTML report: ${reportPath}`));
}

main().catch((e) => {
    console.error(C.red('Fatal:'), e.message);
    process.exit(1);
});
