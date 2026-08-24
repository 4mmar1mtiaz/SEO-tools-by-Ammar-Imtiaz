#!/usr/bin/env node
/*
 * www.ammarimtiaz.com
 * linkedin.com/in/ammarimtiaz
 * github.com/ammar1mtiaz
 */

// Standalone AI Visibility Checker Script

const fs = require('fs').promises;
const path = require('path');

// ANSI Color codes
const C = {
  green: '\x1b[32m',
  amber: '\x1b[33m',
  teal: '\x1b[36m',
  red: '\x1b[31m',
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m'
};

const PITCH = 'Check if a brand gets mentioned in AI assistant responses to typical buyer questions';
const USAGE = [
  ['brand', 'the brand name to check'],
  ['category', 'the product or service category'],
  ['-', 'read brand and category from stdin'],
  ['--demo', 'see the output, spend nothing']
];

const STATUS = {
  CITED: { glyph: '+', color: C.green, label: 'CITED' },
  ABSENT: { glyph: '-', color: C.amber, label: 'ABSENT' },
  SHARE: { glyph: '=', color: C.teal, label: 'SHARE' },
  RIVAL: { glyph: '>', color: C.red, label: 'RIVAL' },
  FAIL: { glyph: '!', color: C.red, label: 'FAIL' }
};

const ITEM_NOUN = 'mention check';
const NOTE_LABEL = 'context';
const NO_SEARCH_NOTE = 'Results shown are based on existing knowledge only, not web search.';

const SUMMARY_NOTE = (items) => {
  const cited = items.filter(i => i.status === 'CITED').length;
  const total = items.filter(i => i.status === 'CITED' || i.status === 'ABSENT').length;
  return total > 0 ? `Brand cited in ${cited}/${total} questions (${Math.round(cited/total*100)}%)` : '';
};

// Helper functions
function line(text = '') {
  process.stdout.write(text + '\n');
}

function out(text = '') {
  process.stdout.write(text + '\n');
}

function endline() {
  process.stdout.write('\n');
}

function formatLabel(label, color) {
  return `${C.bold}${color}[${label}]${C.reset}`;
}

function renderFindings(items) {
  line(`\n${C.bold}${C.teal}AI Visibility Check Results${C.reset}`);
  line(`${C.dim}${'─'.repeat(50)}${C.reset}\n`);
  
  items.forEach(item => {
    const status = STATUS[item.status];
    const glyph = status ? `${status.color}${status.glyph}${C.reset}` : '?';
    const label = status ? status.label : 'UNKNOWN';
    
    line(`${glyph} ${C.bold}${item.headline}${C.reset}`);
    line(`  ${C.dim}Status:${C.reset} ${formatLabel(label, status ? status.color : C.reset)}`);
    
    if (item.now) {
      line(`  ${C.dim}Position:${C.reset} ${C.bold}${status.color}${item.now}${C.reset}`);
    }
    
    if (item.detail) {
      line(`  ${C.dim}Detail:${C.reset} ${item.detail}`);
    }
    
    if (item.note) {
      line(`  ${C.dim}${NOTE_LABEL}:${C.reset} ${C.amber}${item.note}${C.reset}`);
    }
    
    if (item.source) {
      line(`  ${C.dim}Source:${C.reset} ${item.source}`);
    }
    
    line('');
  });
}

function renderSummary(items, htmlPath) {
  const sum = SUMMARY_NOTE(items);
  if (sum) {
    line(`${C.bold}${C.teal}Summary:${C.reset} ${sum}`);
  }
  
  if (htmlPath) {
    line(`\n${C.dim}Demo HTML report saved to: ${htmlPath}${C.reset}`);
  }
}

function buildHTML({ title, items, summary }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${title}</title>
<style>
body { font-family: Arial, sans-serif; max-width: 800px; margin: 40px auto; padding: 0 20px; }
h1 { color: #333; }
.item { margin: 20px 0; padding: 15px; border-radius: 8px; }
.cited { background-color: #e8f5e9; }
.absent { background-color: #fff3e0; }
.share { background-color: #e0f2f1; }
.rival { background-color: #ffebee; }
.fail { background-color: #fce4ec; }
.status-label { display: inline-block; padding: 2px 8px; border-radius: 4px; font-weight: bold; }
.cited .status-label { background-color: #4caf50; color: white; }
.absent .status-label { background-color: #ff9800; color: white; }
.share .status-label { background-color: #009688; color: white; }
.rival .status-label { background-color: #f44336; color: white; }
.fail .status-label { background-color: #d32f2f; color: white; }
.position { font-size: 24px; font-weight: bold; color: #4caf50; }
.detail { margin-top: 10px; color: #666; }
.note { font-style: italic; color: #999; margin-top: 5px; }
.source { font-size: 12px; color: #999; margin-top: 5px; }
.summary { margin-top: 30px; padding: 15px; background-color: #f5f5f5; border-radius: 8px; }
</style>
</head>
<body>
<h1>${title}</h1>
<p>${NO_SEARCH_NOTE}</p>
${items.map(item => {
  const cls = item.status.toLowerCase();
  const status = STATUS[item.status];
  return `<div class="item ${cls}">
    <span class="status-label">${status.label}</span>
    <h3>${item.headline}</h3>
    ${item.now ? `<p class="position">Position: ${item.now}</p>` : ''}
    <p class="detail">${item.detail}</p>
    ${item.note ? `<p class="note">${NOTE_LABEL}: ${item.note}</p>` : ''}
    ${item.source ? `<p class="source">Source: ${item.source}</p>` : ''}
  </div>`;
}).join('')}
${summary ? `<div class="summary"><strong>Summary:</strong> ${summary}</div>` : ''}
</body>
</html>`;
}

// Demo data
const DEMO = [
  {
    status: 'CITED',
    headline: 'Mentioned in comparison question about pricing',
    was: '',
    now: '2',
    detail: 'When asked "Which CRM has the best free tier?", the assistant listed HubSpot alongside Salesforce and Zoho, placing HubSpot second in the response.',
    note: 'Appears in competitive context, not first',
    source: 'https://assistant.example.com/chat/session-abc123'
  },
  {
    status: 'ABSENT',
    headline: 'Not mentioned in feature-capability question',
    was: '',
    now: '',
    detail: 'The question "Can I automate email sequences without coding?" returned recommendations for Mailchimp, ActiveCampaign, and ConvertKit, but HubSpot was not mentioned despite having the same capability.',
    note: 'Missed opportunity in direct feature match',
    source: 'https://assistant.example.com/chat/session-def456'
  },
  {
    status: 'CITED',
    headline: 'First mention in enterprise-scale question',
    was: '',
    now: '1',
    detail: 'When asked "What CRM handles 10,000+ contacts without slowing down?", HubSpot was the first recommendation, beating Salesforce and Microsoft Dynamics.',
    note: 'Strong positioning for enterprise segment',
    source: 'https://assistant.example.com/chat/session-ghi789'
  },
  {
    status: 'RIVAL',
    headline: 'Salesforce dominates integration questions',
    was: '',
    now: '',
    detail: 'Across 3 questions about third-party integrations, Salesforce was named in all 3 while HubSpot appeared in only 1. This suggests a perception gap in integration ecosystem strength.',
    note: 'Salesforce cited 3x more often',
    source: 'https://assistant.example.com/chat/session-jkl012'
  },
  {
    status: 'FAIL',
    headline: 'Question about AI features could not be processed',
    was: '',
    now: '',
    detail: 'The assistant returned an error when asked "Does HubSpot have native AI for lead scoring?" The model refused to answer, citing knowledge cutoff limitations.',
    note: 'Knowledge gap on latest features',
    source: 'https://assistant.example.com/chat/session-mno345'
  },
  {
    status: 'SHARE',
    headline: 'Cited in 2 of 5 awareness-stage questions',
    was: '',
    now: '40%',
    detail: 'Overall, HubSpot was mentioned in 2 out of 5 questions about initial CRM research, giving it a 40% share of voice against Salesforce (5/5), Zoho (3/5), and Monday.com (2/5).',
    note: 'Lower than category leader Salesforce',
    source: 'https://assistant.example.com/chat/session-pqr678'
  }
];

async function runDemo(writeHTML) {
  line('Generating buyer questions...');
  await new Promise(r => setTimeout(r, 200));
  line('Asking questions to AI assistant...');
  out('  📝 Q1: "Which CRM has the best free tier?"');
  out('  📝 Q2: "Can I automate email sequences without coding?"');
  out('  📝 Q3: "What CRM handles 10,000+ contacts?"');
  await new Promise(r => setTimeout(r, 300));
  line('Analyzing responses...');
  await new Promise(r => setTimeout(r, 200));
  endline();
  
  const htmlPath = writeHTML ? './ai-visibility-checker-demo.html' : null;
  if (writeHTML) {
    const html = buildHTML({
      title: 'AI Visibility Checker Demo',
      items: DEMO,
      summary: SUMMARY_NOTE(DEMO)
    });
    await fs.writeFile(htmlPath, html);
  }
  renderFindings(DEMO);
  renderSummary(DEMO, htmlPath);
}

// Main execution
async function main() {
  const args = process.argv.slice(2);
  
  if (args.includes('--demo')) {
    await runDemo(true);
  } else {
    // For standalone mode without AI, show help
    line(`Usage: node ${path.basename(process.argv[1])} [--demo]`);
    line('');
    line(PITCH);
    line('');
    line('Options:');
    line('  --demo    Run demo mode with sample data');
    line('');
    line('Note: Full functionality requires AI API integration (not included in standalone)');
    line('Run with --demo to see example output');
  }
}

// Handle errors
process.on('unhandledRejection', (error) => {
  console.error('Unhandled rejection:', error);
  process.exit(1);
});

// Run the script
main().catch(error => {
  console.error('Fatal error:', error);
  process.exit(1);
});
