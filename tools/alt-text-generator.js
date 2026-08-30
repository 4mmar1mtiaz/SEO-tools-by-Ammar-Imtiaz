#!/usr/bin/env node

// ============================================================
// Links:
//   www.ammarimtiaz.com
//   linkedin.com/in/ammarimtiaz
//   github.com/4mmar1mtiaz
// ============================================================

// ============================================================
// STANDALONE ALT-TEXT GENERATOR
// ============================================================

// --- Global constants (X2) ---
const PITCH = "Analyze HTML for images and suggest accessible alt text using AI.";
const USAGE = [
  ["<input>", "HTML file path or URL to analyze"],
  ["-", "read stdin"],
  ["--demo", "see the output, spend nothing"],
  ["--help", "show this help"]
];
const STATUS = {
  WRITTEN: { glyph: "+", color: null, label: "Written" },
  DECORATIVE: { glyph: "-", color: null, label: "Decorative" },
  USELESS: { glyph: "!", color: null, label: "Useless" },
  TOO_LONG: { glyph: ">", color: null, label: "TooLong" },
  REDUNDANT: { glyph: "x", color: null, label: "Redundant" },
  FAIL: { glyph: "=", color: null, label: "Fail" }
};
const ITEM_NOUN = "image";
const NOTE_LABEL = "Note";
const NO_SEARCH_NOTE = "No live search performed; analysis relies on context extraction.";
const SUMMARY_NOTE = (items) => {
  const pass = items.filter(i => i.status !== "FAIL").length;
  const fail = items.filter(i => i.status === "FAIL").length;
  if (fail === 0) return `${pass} image(s) analyzed.`;
  return `${pass} analyzed, ${fail} failed.`;
};

// --- Colour functions (C) ---
const C = {
  green: (s) => `\x1b[32m${s}\x1b[39m`,
  amber: (s) => `\x1b[33m${s}\x1b[39m`,
  red: (s) => `\x1b[31m${s}\x1b[39m`,
  teal: (s) => `\x1b[36m${s}\x1b[39m`,
  dim: (s) => `\x1b[2m${s}\x1b[22m`,
  text: (s) => s
};
// Set STATUS colors
STATUS.WRITTEN.color = C.green;
STATUS.DECORATIVE.color = C.amber;
STATUS.USELESS.color = C.red;
STATUS.TOO_LONG.color = C.teal;
STATUS.REDUNDANT.color = C.amber;
STATUS.FAIL.color = C.red;

// --- Helpers (bold, bar, wrap, clip, pad) ---
function bold(text) { return `\x1b[1m${text}\x1b[22m`; }
function bar(i, total) {
  const width = 40;
  const filled = Math.round((i / total) * width);
  return '[' + '#'.repeat(filled) + '-'.repeat(width - filled) + ']';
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
  return text.substring(0, n - 3) + '...';
}
function pad(text, n) {
  const str = String(text);
  return str + ' '.repeat(Math.max(0, n - str.length));
}

// --- IO helpers (line, endline, out) ---
let lastLine = '';
function line(text) {
  const maxWidth = process.stdout.columns || 80;
  const cleaned = text.substring(0, maxWidth);
  const padding = ' '.repeat(Math.max(0, lastLine.length - cleaned.length));
  process.stdout.write('\r' + cleaned + padding);
  lastLine = cleaned;
}
function endline() {
  process.stdout.write('\n');
  lastLine = '';
}
function out(text) {
  console.log(text);
}

// --- parseJSON (with fallbacks) ---
function parseJSON(text) {
  // Step 1: direct JSON.parse
  try { return JSON.parse(text); } catch (e) { /* fall through */ }
  
  // Step 2: fenced block fallback ```json ... ```
  const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fenceMatch) {
    try { return JSON.parse(fenceMatch[1].trim()); } catch (e) { /* fall through */ }
  }
  
  // Step 3: brace-scan fallback
  const braceStart = text.indexOf('{');
  const braceEnd = text.lastIndexOf('}');
  if (braceStart !== -1 && braceEnd > braceStart) {
    try { return JSON.parse(text.substring(braceStart, braceEnd + 1)); } catch (e) { /* fall through */ }
  }
  
  throw new Error('Cannot parse JSON from provided text.');
}

// --- mapLimit ---
async function mapLimit(items, limit, fn) {
  const results = [];
  const executing = [];
  for (let i = 0; i < items.length; i++) {
    const p = Promise.resolve().then(() => fn(items[i], i));
    results.push(p);
    if (limit > 0 && items.length > limit) {
      const e = p.then(() => executing.splice(executing.indexOf(e), 1));
      executing.push(e);
      if (executing.length >= limit) {
        await Promise.race(executing);
      }
    }
  }
  return Promise.all(results);
}

// --- ask (provider-agnostic API call) ---
async function ask(P, { system, prompt, schema, maxTokens = 10000 }) {
  const anthropicKey = process.env.ANTHROPIC_API_KEY;
  const openaiKey = process.env.OPENAI_API_KEY;
  const geminiKey = process.env.GEMINI_API_KEY;
  
  let provider, apiUrl, apiKey, model;
  
  if (anthropicKey) {
    provider = 'anthropic';
    apiKey = anthropicKey;
    apiUrl = 'https://api.anthropic.com/v1/messages';
    model = 'claude-3-haiku-20240307';
  } else if (openaiKey) {
    provider = 'openai';
    apiKey = openaiKey;
    apiUrl = 'https://api.openai.com/v1/chat/completions';
    model = 'gpt-4o-mini';
  } else if (geminiKey) {
    provider = 'gemini';
    apiKey = geminiKey;
    apiUrl = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent';
    model = 'gemini-2.0-flash';
  } else {
    throw new Error('No API key found. Set ANTHROPIC_API_KEY, OPENAI_API_KEY, or GEMINI_API_KEY.');
  }
  
  // Build the content with schema instruction
  const schemaInstruction = schema ? `\nReply with valid JSON matching this schema: ${JSON.stringify(schema)}` : '';
  
  if (provider === 'anthropic') {
    const body = {
      model,
      max_tokens: maxTokens,
      system,
      messages: [{ role: 'user', content: prompt + schemaInstruction }]
    };
    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify(body)
    });
    const data = await response.json();
    if (!response.ok) throw new Error(`Anthropic API error: ${data.error?.message || response.statusText}`);
    return data.content[0].text;
  } else if (provider === 'openai') {
    const body = {
      model,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: prompt + schemaInstruction }
      ],
      max_tokens: maxTokens
    };
    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify(body)
    });
    const data = await response.json();
    if (!response.ok) throw new Error(`OpenAI API error: ${data.error?.message || response.statusText}`);
    return data.choices[0].message.content;
  } else if (provider === 'gemini') {
    const url = `${apiUrl}?key=${apiKey}`;
    const body = {
      contents: [{
        parts: [{
          text: `${system}\n\n${prompt}${schemaInstruction}`
        }]
      }],
      generationConfig: {
        maxOutputTokens: maxTokens
      }
    };
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const data = await response.json();
    if (!response.ok) throw new Error(`Gemini API error: ${data.error?.message || response.statusText}`);
    return data.candidates[0].content.parts[0].text;
  }
}

// --- renderFindings ---
function renderFindings(items) {
  const maxWidth = process.stdout.columns || 80;
  
  for (const item of items) {
    const status = STATUS[item.status];
    const glyph = status.glyph;
    const colorFn = status.color || C.text;
    
    // Headline with glyph and status
    const statusText = pad(status.label, 10);
    const headText = `${glyph} [${colorFn(statusText)}] ${colorFn(bold(item.headline))}`;
    out(headText);
    
    // Detail (wrapped)
    const detailWrapped = wrap(item.detail, maxWidth - 4);
    for (const lineDetail of detailWrapped.split('\n')) {
      out(`  ${C.dim(lineDetail)}`);
    }
    
    // Source
    if (item.source) {
      out(`  ${C.dim('src:')} ${C.teal(clip(item.source, maxWidth - 10))}`);
    }
    
    // Was/Now
    if (item.was) out(`  was:  ${C.amber(clip(item.was, maxWidth - 10))}`);
    if (item.now) out(`  now:  ${C.green(clip(item.now, maxWidth - 10))}`);
    
    // Note
    if (item.note) {
      out(`  ${C.dim('→')} ${C.text(item.note)}`);
    }
    
    out(''); // blank line between items
  }
}

// --- renderSummary ---
function renderSummary(items, htmlPath) {
  const total = items.length;
  const counts = {};
  for (const statusKey of Object.keys(STATUS)) {
    counts[statusKey] = items.filter(i => i.status === statusKey).length;
  }
  
  out(bold('Summary:'));
  const maxWidth = process.stdout.columns || 80;
  for (const [key, status] of Object.entries(STATUS)) {
    const count = counts[key] || 0;
    const colorFn = status.color || C.text;
    out(colorFn(`${status.glyph} [${pad(status.label, 10)}] ${count} ${ITEM_NOUN}${count !== 1 ? 's' : ''}`));
  }
  
  if (htmlPath) {
    out(C.green(`\nHTML report written to: ${htmlPath}`));
  }
  
  const note = SUMMARY_NOTE(items);
  if (note) out(`\n${C.dim(note)}`);
}

// --- buildHTML ---
function buildHTML({ subject, body }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Alt Text Generator Report - ${subject}</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 900px; margin: 2rem auto; padding: 0 1rem; line-height: 1.6; color: #1a1a1a; }
  h1 { border-bottom: 2px solid #e0e0e0; padding-bottom: 0.5rem; }
  .item { margin: 1.5rem 0; padding: 0.75rem; border: 1px solid #d0d0d0; border-radius: 8px; }
  .status { display: inline-block; padding: 0.125rem 0.5rem; border-radius: 4px; font-weight: bold; font-size: 0.8rem; }
  .status-WRITTEN { background: #d4edda; color: #155724; border: 1px solid #c3e6cb; }
  .status-DECORATIVE { background: #fff3cd; color: #856404; border: 1px solid #ffeeba; }
  .status-USELESS { background: #f8d7da; color: #721c24; border: 1px solid #f5c6cb; }
  .status-TOO_LONG { background: #d1ecf1; color: #0c5460; border: 1px solid #bee5eb; }
  .status-REDUNDANT { background: #fff3cd; color: #856404; border: 1px solid #ffeeba; }
  .status-FAIL { background: #f8d7da; color: #721c24; border: 1px solid #f5c6cb; }
  .headline { font-weight: bold; font-size: 1.1rem; margin-bottom: 0.25rem; }
  .meta { font-size: 0.85rem; color: #666; margin: 0.25rem 0; }
  .detail { margin: 0.5rem 0; color: #333; }
  .note { font-style: italic; color: #555; margin-top: 0.25rem; }
  code { background: #f0f0f0; padding: 0.125rem 0.25rem; border-radius: 3px; }
  img { max-width: 100%; }
  .summary { margin-top: 2rem; padding: 1rem; background: #f5f5f5; border-radius: 8px; }
</style>
</head>
<body>
<h1>Alt Text Generator Report</h1>
<p><strong>Subject:</strong> ${subject}</p>
<hr>
${body}
</body>
</html>`;
}

// --- Demo data (X3) ---
const DEMO = [
  {
    status: "WRITTEN",
    headline: "hero-banner.jpg needs descriptive alt text",
    was: "Decorative banner image",
    now: "Smiling woman holding a laptop with code on screen, standing in a modern office with plants",
    detail: "This is the primary hero image on the homepage. The current alt text is generic and doesn't describe the specific content. The suggested text captures the person, action, and setting for screen reader users.",
    note: "Consider adjusting if the image changes with promotions",
    source: "https://example.com/images/hero-banner.jpg"
  },
  {
    status: "DECORATIVE",
    headline: "divider-line.svg should have empty alt text",
    was: "Blue decorative divider",
    now: "",
    detail: "This SVG is purely decorative, separating sections with a visual line. Adding alt text here would clutter the experience for screen reader users. Setting alt=\"\" correctly marks it as decorative.",
    note: "Ensure the surrounding headings provide enough context",
    source: "https://example.com/assets/divider-line.svg"
  },
  {
    status: "USELESS",
    headline: "icon-gear.png has alt matching filename",
    was: "icon-gear.png",
    now: "Settings gear icon representing configuration options",
    detail: "The alt text 'icon-gear.png' reads the filename, not a description. This provides no value to assistive technology users. Filename-based alt text is a common accessibility anti-pattern.",
    note: "Replace all filename-based alt texts with meaningful descriptions",
    source: "https://example.com/icons/icon-gear.png"
  },
  {
    status: "TOO_LONG",
    headline: "team-photo-2024.jpg alt exceeds recommended limit",
    was: "The entire team standing in front of the office building on a sunny afternoon. Jane is holding the award, Mark is holding a banner that says 'Best Workplace 2024', and everyone is smiling. The building has glass windows reflecting the sky. There is a potted plant on the left side near the entrance. The grass is green and well-maintained.",
    now: "Team photo outside office building with 'Best Workplace 2024' banner and award",
    detail: "The existing alt text is 345 characters, far exceeding the 125-character recommendation. Screen readers will read the entire description verbatim. The shortened version keeps the essential information while being concise.",
    note: "Consider using aria-describedby for longer descriptions if legally required",
    source: "https://example.com/photos/team-photo-2024.jpg"
  },
  {
    status: "REDUNDANT",
    headline: "product-shot.jpg starts with 'Image of'",
    was: "Image of a blue running shoe on a white background",
    now: "Blue running shoe with orange accents on white background",
    detail: "Starting alt text with 'Image of' or 'Picture of' is redundant because screen readers already announce that an image is present. The fix removes that phrase while keeping the description of the shoe's color and style.",
    note: "Audit other images for similar 'Image of' / 'Picture of' patterns",
    source: "https://example.com/products/product-shot.jpg"
  },
  {
    status: "FAIL",
    headline: "chart-2024-q4.png could not be processed",
    was: "Q4 2024 revenue chart",
    now: "",
    detail: "Failed to generate alternative text: rate limit exceeded on the API call. The image may need to be processed again during off-peak hours. No context was extracted from the surrounding page due to timeout.",
    note: "Retry with a larger maxTokens or during lower traffic",
    source: "https://example.com/charts/chart-2024-q4.png"
  }
];

// --- runDemo ---
async function runDemo(writeHTML) {
  line('Running demo with pre-built sample...');
  await new Promise(r => setTimeout(r, 300));
  line('Processing 6 images...');
  await new Promise(r => setTimeout(r, 300));
  endline();
  
  out(bold('Demo Results:'));
  out('');
  renderFindings(DEMO);
  
  let htmlPath = null;
  if (writeHTML) {
    const itemsHTML = DEMO.map(item => {
      const status = STATUS[item.status];
      return `<div class="item">
        <span class="status status-${item.status}">${status.glyph} ${status.label}</span>
        <div class="headline">${item.headline}</div>
        <div class="detail">${item.detail}</div>
        <div class="meta"><strong>Was:</strong> ${item.was || '<em>none</em>'}</div>
        <div class="meta"><strong>Now:</strong> ${item.now || '<em>decorative (empty)</em>'}</div>
        <div class="note">${item.note ? '→ ' + item.note : ''}</div>
        <div class="meta"><code>${item.source}</code></div>
      </div>`;
    }).join('\n');
    
    const summaryHTML = (() => {
      let s = '<div class="summary"><h2>Summary</h2><ul>';
      for (const [key, status] of Object.entries(STATUS)) {
        const count = DEMO.filter(i => i.status === key).length;
        s += `<li><span class="status status-${key}">${status.glyph} ${status.label}</span>: ${count}</li>`;
      }
      s += '</ul></div>';
      return s;
    })();
    
    const html = buildHTML({ subject: 'Demo Report (No API Calls)', body: itemsHTML + '\n' + summaryHTML });
    const fs = await import('fs');
    htmlPath = './alt-text-generator-demo.html';
    fs.writeFileSync(htmlPath, html, 'utf-8');
  }
  
  renderSummary(DEMO, htmlPath);
}

// --- run (main analysis function) ---
async function run(P, input, sourceName) {
  // Determine if input is HTML or a URL
  const isURL = input.startsWith('http://') || input.startsWith('https://');
  let html;
  
  line('Fetching/reading source...');
  if (isURL) {
    try {
      const response = await fetch(input);
      html = await response.text();
    } catch (e) {
      throw new Error(`Failed to fetch URL: ${e.message}`);
    }
  } else {
    html = input;
  }
  endline();
  
  // Step 2: Extract images with regex
  line('Extracting images from HTML...');
  const imgRegex = /<img[^>]*src=["']([^"']+)["'][^>]*>/gi;
  const figureRegex = /<figure[^>]*>[\s\S]*?<\/figure>/gi;
  const headingRegex = /<h[1-6][^>]*>(.*?)<\/h[1-6]>/gi;
  
  const images = [];
  let match;
  
  // Collect all headings with their order
  const headings = [];
  while ((match = headingRegex.exec(html)) !== null) {
    headings.push({
      order: match.index,
      text: match[1].replace(/<[^>]*>/g, '').trim()
    });
  }
  
  // Collect all figures for figcaption context
  const figures = [];
  while ((match = figureRegex.exec(html)) !== null) {
    figures.push({
      html: match[0],
      index: match.index
    });
  }
  
  // Extract image details
  while ((match = imgRegex.exec(html)) !== null) {
    const imgTag = match[0];
    const srcMatch = imgTag.match(/src=["']([^"']+)["']/);
    if (!srcMatch) continue;
    const src = srcMatch[1];
    
    // Find alt
    const altMatch = imgTag.match(/alt=["']([^"']*)["']/);
    const alt = altMatch ? altMatch[1] : '';
    
    // Width/height
    const widthMatch = imgTag.match(/width=["'](\d+)["']/);
    const heightMatch = imgTag.match(/height=["'](\d+)["']/);
    const width = widthMatch ? widthMatch[1] : null;
    const height = heightMatch ? heightMatch[1] : null;
    
    // Check if inside <a>
    const beforeTag = html.substring(0, match.index);
    const afterTag = html.substring(match.index + imgTag.length);
    const inLink = /<a\b[^>]*>([^]*?)/.test(beforeTag) && !/<\/a>/.test(afterTag.substring(0, afterTag.indexOf('</a>')));
    
    // Check if inside <figure> with figcaption
    let figcaption = '';
    for (const fig of figures) {
      if (match.index >= fig.index && match.index < fig.index + fig.html.length) {
        const captionMatch = fig.html.match(/<figcaption[^>]*>([\s\S]*?)<\/figcaption>/i);
        if (captionMatch) {
          figcaption = captionMatch[1].replace(/<[^>]*>/g, '').trim();
        }
        break;
      }
    }
    
    // Nearest heading above
    let nearestHeading = '';
    for (let i = headings.length - 1; i >= 0; i--) {
      if (headings[i].order < match.index) {
        nearestHeading = headings[i].text;
        break;
      }
    }
    
    // Classification in code
    let defect = null;
    if (inLink && alt === '') {
      defect = 'DECORATIVE';
    } else if (alt.includes(src.split('/').pop().split('?')[0].split('#')[0])) {
      defect = 'USELESS';
    } else if (alt.length > 125) {
      defect = 'TOO_LONG';
    } else if (/^(image of|picture of)\b/i.test(alt.trim())) {
      defect = 'REDUNDANT';
    }
    
    // Build context for AI
    const context = {
      src,
      alt,
      width,
      height,
      inLink,
      figcaption,
      nearestHeading,
      defect,
      surroundingText: '' // Would extract more context in production
    };
    
    images.push(context);
  }
  
  if (images.length === 0) {
    out(C.amber('No images found in the provided HTML.'));
    return [];
  }
  
  line(`Found ${images.length} images. Classifying defects in code...`);
  await new Promise(r => setTimeout(r, 100));
  endline();
  
  // Step 3 & 4: Classify and call AI
  const results = [];
  let processed = 0;
  
  for (const img of images) {
    processed++;
    line(`Processing image ${processed}/${images.length}: ${clip(img.src, 40)}`);
    
    try {
      // Build prompt for this image
      const prompt = `Analyze this image context and suggest appropriate alt text.

Image src: ${img.src}
Existing alt: "${img.alt}"
Width: ${img.width || 'unknown'}  Height: ${img.height || 'unknown'}
Inside link: ${img.inLink}
Figcaption: "${img.figcaption || 'none'}"
Nearest heading: "${img.nearestHeading || 'none'}"
Code-level defect: ${img.defect || 'none'}

Context: This image appears in an HTML document. The surrounding heading and figcaption provide context.

Rules:
- If decorative (alt="" appropriate because the adjacent text says it all), set decorative: true
- Otherwise suggest alt text under 125 characters
- Never start with "image of" or "picture of"
- Describe what matters about the image in this context`;

      const text = await ask(P, {
        system: "You are an accessibility expert that suggests alt text for images. Respond only with valid JSON matching the schema.",
        prompt,
        schema: { alts: [{ src: "string", alt: "string", decorative: "boolean", reasoning: "string" }] },
        maxTokens: 2000
      });
      
      const data = parseJSON(text);
      
      if (!data.alts || data.alts.length === 0) {
        throw new Error('AI returned empty alts array');
      }
      
      const suggestion = data.alts[0];
      
      // Determine final status
      let status;
      let now = '';
      
      if (suggestion.decorative) {
        status = 'DECORATIVE';
        now = '';
      } else if (img.defect === 'USELESS') {
        status = 'USELESS';
        now = suggestion.alt;
      } else if (img.defect === 'TOO_LONG') {
        status = 'TOO_LONG';
        now = suggestion.alt;
      } else if (img.defect === 'REDUNDANT') {
        status = 'REDUNDANT';
        now = suggestion.alt;
      } else if (suggestion.alt && suggestion.alt.length > 0) {
        status = 'WRITTEN';
        now = suggestion.alt;
      } else {
        status = 'WRITTEN'; // fallback
        now = suggestion.alt;
      }
      
      results.push({
        status,
        headline: `${img.src.split('/').pop()} ${status.toLowerCase() === 'written' ? 'needs alt text' : 'review needed'}`,
        was: img.alt || '(none)',
        now,
        detail: suggestion.reasoning || `AI analysis for image ${img.src}`,
        note: status === 'DECORATIVE' ? 'Decorative image, alt="" recommended' : 
              status === 'WRITTEN' ? 'New alt text suggested' : 
              status === 'USELESS' ? 'Filename-based alt replaced' : 
              status === 'TOO_LONG' ? 'Alt text trimmed to under 125 chars' : 
              status === 'REDUNDANT' ? 'Redundant prefix removed' : '',
        source: img.src
      });
      
    } catch (err) {
      results.push({
        status: 'FAIL',
        headline: `${img.src.split('/').pop()} processing failed`,
        was: img.alt || '(none)',
        now: '',
        detail: `Error: ${err.message}`,
        note: 'Image could not be analyzed',
        source: img.src
      });
    }
  }
  
  endline();
  return results;
}

// --- Entry point ---
async function main() {
  const args = process.argv.slice(2);
  
  if (args.includes('--help') || args.length === 0) {
    out(bold('Alt Text Generator'));
    out(PITCH);
    out('');
    out(bold('Usage:'));
    for (const [arg, desc] of USAGE) {
      out(`  ${pad(arg, 12)} ${desc}`);
    }
    out('');
    out(bold('Environment:'));
    out(`  ANTHROPIC_API_KEY  (for Claude)`);
    out(`  OPENAI_API_KEY     (for GPT)`);
    out(`  GEMINI_API_KEY     (for Gemini)`);
    out('');
    out(bold('Status labels:'));
    for (const [key, val] of Object.entries(STATUS)) {
      const colorFn = val.color || C.text;
      out(colorFn(`  ${val.glyph} ${pad(val.label, 10)} ${key}`));
    }
    return;
  }
  
  if (args.includes('--demo')) {
    const writeHTML = args.includes('--html');
    await runDemo(writeHTML);
    return;
  }
  
  // Read input
  let input;
  let sourceName;
  const inputArg = args[0];
  
  if (inputArg === '-' || !inputArg) {
    // Read stdin
    const fs = await import('fs');
    input = fs.readFileSync('/dev/stdin', 'utf-8');
    sourceName = 'stdin';
  } else if (inputArg.startsWith('http://') || inputArg.startsWith('https://')) {
    sourceName = inputArg;
    const response = await fetch(inputArg);
    input = await response.text();
  } else {
    // Read file
    const fs = await import('fs');
    input = fs.readFileSync(inputArg, 'utf-8');
    sourceName = inputArg;
  }
  
  // Determine provider for status messages
  const providerName = process.env.ANTHROPIC_API_KEY ? 'Claude (Anthropic)' :
                       process.env.OPENAI_API_KEY ? 'GPT (OpenAI)' :
                       process.env.GEMINI_API_KEY ? 'Gemini (Google)' : 'none';
  
  out(bold(`Using ${providerName}`));
  out('');
  
  const results = await run(P, input, sourceName);
  
  out(bold('Findings:'));
  out('');
  renderFindings(results);
  
  // Build HTML report
  const itemsHTML = results.map(item => {
    const status = STATUS[item.status];
    return `<div class="item">
      <span class="status status-${item.status}">${status.glyph} ${status.label}</span>
      <div class="headline">${item.headline}</div>
      <div class="detail">${item.detail}</div>
      <div class="meta"><strong>Was:</strong> ${item.was || '<em>none</em>'}</div>
      <div class="meta"><strong>Now:</strong> ${item.now || '<em>decorative (empty)</em>'}</div>
      <div class="note">${item.note ? '→ ' + item.note : ''}</div>
      <div class="meta"><code>${item.source}</code></div>
    </div>`;
  }).join('\n');
  
  const summaryHTML = (() => {
    let s = '<div class="summary"><h2>Summary</h2><ul>';
    for (const [key, status] of Object.entries(STATUS)) {
      const count = results.filter(i => i.status === key).length;
      s += `<li><span class="status status-${key}">${status.glyph} ${status.label}</span>: ${count}</li>`;
    }
    s += '</ul></div>';
    return s;
  })();
  
  const html = buildHTML({ subject: sourceName, body: itemsHTML + '\n' + summaryHTML });
  const fs = await import('fs');
  const reportPath = './alt-text-report.html';
  fs.writeFileSync(reportPath, html, 'utf-8');
  
  renderSummary(results, reportPath);
}

main().catch(err => {
  console.error(C.red(`Fatal error: ${err.message}`));
  process.exit(1);
});
