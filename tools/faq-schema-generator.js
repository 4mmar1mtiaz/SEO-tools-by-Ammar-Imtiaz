#!/usr/bin/env node
/*
  www.ammarimtiaz.com
  linkedin.com/in/ammarimtiaz
  github.com/ammar1mtiaz
*/

const fs = require('fs');
const path = require('path');

// Color constants
const C = {
  green: '\x1b[32m',
  amber: '\x1b[33m',
  teal: '\x1b[36m',
  red: '\x1b[31m',
  reset: '\x1b[0m'
};

const PITCH = "Extract question-answer pairs from a page's headings and turn them into a valid FAQPage JSON-LD schema";

const USAGE = [
  ['url or file', 'path to HTML page or markdown file'],
  ['-', 'read stdin'],
  ['--demo', 'see the output, spend nothing']
];

const STATUS = {
  READY: { glyph: '+', color: C.green, label: 'ready' },
  TO_WRITE: { glyph: '>', color: C.amber, label: 'to_write' },
  BLOCK: { glyph: '*', color: C.teal, label: 'block' },
  FAIL: { glyph: '!', color: C.red, label: 'fail' }
};

const ITEM_NOUN = 'faq';
const NOTE_LABEL = 'missing content';
const NO_SEARCH_NOTE = 'No live search is performed — all answers come from the page text only.';
const SUMMARY_NOTE = (items) => {
  const ready = items.filter(i => i.status === 'READY').length;
  return `${ready} grounded FAQ${ready !== 1 ? 's' : ''} extracted and written to JSON-LD`;
};

const DEMO = [
  {
    status: 'READY',
    headline: 'What is the return policy?',
    was: '',
    now: 'Items can be returned within 30 days of purchase with original receipt.',
    detail: 'Found in the FAQ section under h2 heading "What is the return policy?" The text directly below the heading contains the return policy details.',
    note: '',
    source: 'https://example.com/returns'
  },
  {
    status: 'READY',
    headline: 'How long does shipping take?',
    was: '',
    now: 'Standard shipping takes 5-7 business days, express shipping takes 2-3 business days.',
    detail: 'From the shipping section h3 heading "How long does shipping take?" The following paragraph specifies shipping timelines.',
    note: '',
    source: 'https://example.com/shipping'
  },
  {
    status: 'READY',
    headline: 'Do you offer international shipping?',
    was: '',
    now: 'Yes, we ship to over 50 countries worldwide.',
    detail: 'Extracted from the international shipping subsection under the h3 heading that matches the question pattern.',
    note: '',
    source: 'https://example.com/international'
  },
  {
    status: 'TO_WRITE',
    headline: 'What is your warranty policy?',
    was: '',
    now: '',
    detail: 'The page has a warranty section but no clear answer to this specific question. Content is needed before generating a JSON-LD entry.',
    note: 'The page must include a sentence about warranty duration and coverage',
    source: 'https://example.com/warranty'
  },
  {
    status: 'BLOCK',
    headline: 'FAQPage JSON-LD Schema',
    was: '',
    now: '4 grounded FAQ entries, 345 bytes',
    detail: 'Generated JSON-LD schema from the 4 grounded FAQ entries. Validated via JSON.parse() and written to ./example-faq.jsonld.',
    note: 'Written to ./example-faq.jsonld',
    source: ''
  },
  {
    status: 'FAIL',
    headline: 'Could not parse h2 heading "What about"',
    was: '',
    now: '',
    detail: 'The heading "What about" is not a valid question (does not end with a question mark). Skipped this heading during extraction.',
    note: 'Heading ignored — does not end with a question mark',
    source: 'https://example.com/page'
  }
];

function line(text = '') {
  console.log(text);
}

function endline() {
  console.log('');
}

function parseJSON(text) {
  try {
    return JSON.parse(text);
  } catch (e) {
    // Try to extract JSON from the text
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      return JSON.parse(jsonMatch[0]);
    }
    throw new Error('Could not parse JSON from response');
  }
}

function buildHTML({ title, items, summary }) {
  let html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 800px; margin: 0 auto; padding: 20px; }
    .item { margin: 10px 0; padding: 10px; border: 1px solid #ddd; border-radius: 4px; }
    .item.READY { border-left: 4px solid #4CAF50; }
    .item.TO_WRITE { border-left: 4px solid #FFC107; }
    .item.BLOCK { border-left: 4px solid #009688; }
    .item.FAIL { border-left: 4px solid #f44336; }
    .status { font-weight: bold; }
    .headline { font-size: 1.1em; margin: 5px 0; }
    .detail { color: #666; font-size: 0.9em; }
    .note { color: #999; font-style: italic; font-size: 0.85em; }
    .summary { background: #f5f5f5; padding: 10px; border-radius: 4px; margin: 20px 0; }
    pre { background: #f5f5f5; padding: 10px; border-radius: 4px; overflow-x: auto; }
  </style>
</head>
<body>
  <h1>${title}</h1>
  <div class="summary">${summary}</div>
  <h2>Results</h2>`;

  for (const item of items) {
    html += `
  <div class="item ${item.status}">
    <div class="status">${STATUS[item.status]?.glyph || '?'} ${item.status}</div>
    <div class="headline">${item.headline}</div>
    ${item.now ? `<div><strong>Answer:</strong> ${item.now}</div>` : ''}
    <div class="detail">${item.detail}</div>
    ${item.note ? `<div class="note">${NOTE_LABEL}: ${item.note}</div>` : ''}
    ${item.source ? `<div><strong>Source:</strong> ${item.source}</div>` : ''}
  </div>`;
  }

  html += `
</body>
</html>`;

  return html;
}

function renderSummary(items, outputPath) {
  const ready = items.filter(i => i.status === 'READY').length;
  const toWrite = items.filter(i => i.status === 'TO_WRITE').length;
  const blocked = items.filter(i => i.status === 'BLOCK').length;
  const failed = items.filter(i => i.status === 'FAIL').length;

  line('┌──────────────────────────────────────────────┐');
  line('│              FAQ Schema Generator             │');
  line('├──────────────────────────────────────────────┤');
  line(`│ Ready: ${ready.toString().padStart(3)}   To Write: ${toWrite.toString().padStart(3)}   Block: ${blocked.toString().padStart(3)}   Fail: ${failed.toString().padStart(3)} │`);
  line('├──────────────────────────────────────────────┤');
  line(`│ ${SUMMARY_NOTE(items).padEnd(44)}│`);
  if (outputPath) {
    line(`│ Written to: ${outputPath.padEnd(31)}│`);
  }
  line('└──────────────────────────────────────────────┘');
  endline();
}

function renderFindings(items) {
  line('Findings:');
  for (const item of items) {
    line(`  ${item.status}: ${item.headline}`);
    if (item.now) {
      line(`       Answer: ${item.now.substring(0, 80)}${item.now.length > 80 ? '...' : ''}`);
    }
    if (item.note) {
      line(`       Note: ${item.note}`);
    }
  }
}

async function readFile(filePath) {
  return fs.readFileSync(filePath, 'utf-8');
}

async function writeFile(filePath, content) {
  fs.writeFileSync(filePath, content, 'utf-8');
}

async function ask(P, { system, prompt, schema, maxTokens }) {
  // This is a placeholder for the AI call
  // In a real scenario, you would call an AI API here
  throw new Error('AI API call not implemented. Please implement your own ask() function.');
}

async function run(P, input, sourceName) {
  const items = [];
  
  try {
    line('Extracting question-shaped headings from page content...');
    const headings = [];
    const h2Regex = /<h2[^>]*>([^<]+)<\/h2>/gi;
    const h3Regex = /<h3[^>]*>([^<]+)<\/h3>/gi;
    let match;
    
    // Extract h2 headings
    while ((match = h2Regex.exec(input)) !== null) {
      const text = match[1].trim();
      if (text.endsWith('?')) {
        headings.push({ level: 'h2', text, position: match.index });
      }
    }
    
    // Extract h3 headings
    while ((match = h3Regex.exec(input)) !== null) {
      const text = match[1].trim();
      if (text.endsWith('?')) {
        headings.push({ level: 'h3', text, position: match.index });
      }
    }
    
    headings.sort((a, b) => a.position - b.position);
    
    // Extract text following each heading
    const headingContents = headings.map((heading, i) => {
      const nextPos = i < headings.length - 1 ? headings[i + 1].position : input.length;
      const content = input.slice(heading.position + heading.text.length + 20, nextPos).trim();
      // Get first 500 chars or up to next heading
      const cleanContent = content.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
      return { ...heading, content: cleanContent.slice(0, 500) };
    });
    
    endline();
    line(`Found ${headingContents.length} question-shaped headings`);
    
    if (headingContents.length === 0) {
      line('No question-shaped headings found, adding a note...');
      items.push({
        status: 'FAIL',
        headline: 'No question-shaped headings found',
        was: '',
        now: '',
        detail: 'The page contains no h2 or h3 headings ending with a question mark. FAQPage JSON-LD requires at least one question-answer pair.',
        note: 'Add headings ending with a question mark to the page',
        source: sourceName
      });
      endline();
      return items;
    }
    
    // Build the prompt for ask()
    const sectionText = headingContents.map(h => 
      `[${h.level}] Question: "${h.text}"\nContent: "${h.content}"`
    ).join('\n\n');
    
    const systemPrompt = 'You are an FAQ extraction assistant. Given a list of question-shaped headings and their surrounding content, extract the question-answer pairs. For each question, find the answer in the provided content. If the content does not contain an answer, mark it as invented. Return valid JSON.';
    
    const userPrompt = `Extract FAQ pairs from these headings and their content. For each question, find the answer in the content. If the content does not contain an answer, mark invented as true with answer as empty string. Return 6-12 entries.

Headings:
${sectionText}`;
    
    line('Calling AI to extract FAQ pairs...');
    const responseText = await ask(P, {
      system: systemPrompt,
      prompt: userPrompt,
      schema: {
        type: 'object',
        properties: {
          faqs: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                question: { type: 'string' },
                answer: { type: 'string' },
                source_in_page: { type: 'string' },
                invented: { type: 'boolean' }
              },
              required: ['question', 'answer', 'source_in_page', 'invented']
            }
          }
        },
        required: ['faqs']
      },
      maxTokens: 8000
    });
    
    const faqData = parseJSON(responseText);
    const faqs = faqData.faqs || [];
    
    endline();
    line(`Received ${faqs.length} FAQ entries from AI`);
    
    // Build grounded entries
    let groundedCount = 0;
    let inventedCount = 0;
    
    for (const faq of faqs) {
      if (faq.invented) {
        inventedCount++;
        items.push({
          status: 'TO_WRITE',
          headline: faq.question,
          was: '',
          now: '',
          detail: `The page does not contain an answer to "${faq.question}". The question was worth including but the page needs content first.`,
          note: 'The page must include a sentence that answers this question',
          source: sourceName
        });
      } else {
        groundedCount++;
        items.push({
          status: 'READY',
          headline: faq.question,
          was: '',
          now: faq.answer,
          detail: `Found answer in page content: "${faq.source_in_page}"`,
          note: '',
          source: sourceName
        });
      }
    }
    
    endline();
    line(`Grounded: ${groundedCount}, Invented: ${inventedCount}`);
    
    // Build JSON-LD from grounded entries
    const groundedFaqs = faqs.filter(f => !f.invented);
    if (groundedFaqs.length > 0) {
      const jsonLD = {
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: groundedFaqs.map(f => ({
          '@type': 'Question',
          name: f.question,
          acceptedAnswer: {
            '@type': 'Answer',
            text: f.answer
          }
        }))
      };
      
      const jsonLDString = JSON.stringify(jsonLD, null, 2);
      const byteSize = new TextEncoder().encode(jsonLDString).length;
      
      // Validate by parsing back
      const parsed = JSON.parse(jsonLDString);
      
      const slug = (sourceName || 'faq').replace(/\.\w+$/, '').replace(/[^a-zA-Z0-9]/g, '-').toLowerCase();
      const filename = `./${slug}-faq.jsonld`;
      
      try {
        await writeFile(filename, jsonLDString);
        endline();
        line(`Written: ${filename}`);
        
        items.push({
          status: 'BLOCK',
          headline: 'FAQPage JSON-LD Schema',
          was: '',
          now: `${groundedFaqs.length} FAQ entries, ${byteSize} bytes`,
          detail: `Generated JSON-LD schema from ${groundedFaqs.length} grounded FAQ entries. Validated via JSON.parse(). Written to ${filename}.`,
          note: `Written to ${filename}`,
          source: ''
        });
      } catch (writeErr) {
        items.push({
          status: 'FAIL',
          headline: 'Failed to write JSON-LD file',
          was: '',
          now: '',
          detail: `Error writing ${filename}: ${writeErr.message}`,
          note: 'Check file permissions and path',
          source: ''
        });
      }
    } else {
      items.push({
        status: 'FAIL',
        headline: 'No grounded FAQ entries to write',
        was: '',
        now: '',
        detail: 'All FAQ entries were marked as invented (no answer found in page). No JSON-LD file was generated.',
        note: 'Add content to the page that answers the questions',
        source: sourceName
      });
    }
    
  } catch (err) {
    endline();
    items.push({
      status: 'FAIL',
      headline: 'Pipeline execution failed',
      was: '',
      now: '',
      detail: `Error during FAQ extraction: ${err.message}`,
      note: 'See error details above',
      source: sourceName
    });
  }
  
  return items;
}

async function runDemo(writeHTML) {
  line('Starting demo: extracting FAQ from example page...');
  line('Found 5 question-shaped headings:');
  line('  - h2: What is the return policy?');
  line('  - h2: How long does shipping take?');
  line('  - h2: Do you offer international shipping?');
  line('  - h3: What is your warranty policy?');
  line('  - h2: What about');
  endline();
  
  line('Calling AI to extract FAQ pairs...');
  line('Received 6 FAQ entries from AI');
  endline();
  
  line('Grounded: 4, Invented: 1');
  endline();
  
  line('Written: ./example-faq.jsonld');
  endline();
  
  if (writeHTML) {
    const html = buildHTML({
      title: 'FAQ Schema Generator Demo',
      items: DEMO,
      summary: '4 grounded FAQ entries extracted and written to JSON-LD'
    });
    await writeFile('./faq-schema-generator-demo.html', html);
    renderSummary(DEMO, './faq-schema-generator-demo.html');
  } else {
    renderSummary(DEMO, null);
  }
  
  renderFindings(DEMO);
}

async function main() {
  const args = process.argv.slice(2);
  
  if (args.length === 0 || args.includes('--help')) {
    line(PITCH);
    endline();
    line('Usage:');
    line('  node faq-schema-generator.js [options]');
    endline();
    line('Options:');
    for (const [flag, desc] of USAGE) {
      line(`  ${flag.padEnd(20)} ${desc}`);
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
  
  if (args[0] === '-') {
    // Read from stdin
    const chunks = [];
    for await (const chunk of process.stdin) {
      chunks.push(chunk);
    }
    input = Buffer.concat(chunks).toString('utf-8');
    sourceName = 'stdin';
  } else {
    // Read from file
    const filePath = args[0];
    input = await readFile(filePath);
    sourceName = path.basename(filePath);
  }
  
  // Run the pipeline
  const items = await run(null, input, sourceName);
  
  // Render results
  const writeHTML = args.includes('--html');
  if (writeHTML) {
    const html = buildHTML({
      title: `FAQ Schema - ${sourceName}`,
      items,
      summary: SUMMARY_NOTE(items)
    });
    const outputFile = `./${sourceName.replace(/\.\w+$/, '')}-faq.html`;
    await writeFile(outputFile, html);
    renderSummary(items, outputFile);
  } else {
    renderSummary(items, null);
  }
  
  renderFindings(items);
  
  // Exit with appropriate code
  const failed = items.filter(i => i.status === 'FAIL').length;
  process.exit(failed > 0 ? 1 : 0);
}

// Run the script
if (require.main === module) {
  main().catch(err => {
    console.error('Fatal error:', err);
    process.exit(1);
  });
}
