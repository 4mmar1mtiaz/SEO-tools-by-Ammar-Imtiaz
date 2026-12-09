# SEO Tools by Ammar Imtiaz

**21 free SEO tools that run in your terminal, plus a curated library of open-source SEO software.** Run a site audit, generate and validate `llms.txt`, check which AI crawlers your robots.txt allows, measure meta titles in real pixel width, generate and validate schema markup, find broken links, and cluster keywords by intent.

Every tool in `tools/` is one file, has zero dependencies, and uses your own API key. MIT licensed.

Built by [Ammar Imtiaz](https://www.ammarimtiaz.com).

```bash
git clone https://github.com/4mmar1mtiaz/SEO-tools-by-Ammar-Imtiaz.git
cd SEO-tools-by-Ammar-Imtiaz
node tools/seo-audit.js --demo
```

No API key needed for that. Add one when you want it pointed at your own site.

---

## Why these exist

Search stopped being one channel. A page now has to satisfy a crawler, a ranking system, and a set of answer engines that will summarise it without ever sending a click. Most SEO tooling was built for the first two and has bolted the third on as a marketing word.

Half the tools in this repo are conventional technical SEO: audits, schema, sitemaps, headings, broken links. The other half exist because of the shift: `llms.txt` generation and validation, AI crawler access checks, answer engine scoring, and brand visibility inside assistant responses. Both halves matter now, so both are here.

The whole set runs offline against your own site, with no crawl budget purchased from anyone and no dashboard in between.

---

## The 21 tools

### Answer engine optimization (AEO) and generative engine optimization (GEO)

| Tool | What it does | The question it answers |
|---|---|---|
| [`aeo-score`](#aeo-score) | Deterministic 100-point score across access, llms.txt, entity presence and answerability | What is my AEO score? |
| [`llms-txt-generator`](#llms-txt-generator) | Builds `llms.txt` and `llms-full.txt` from a live site | How do I create an llms.txt file? |
| [`llms-txt-validator`](#llms-txt-validator) | Checks structure, absolute URLs and required sections | Is my llms.txt correct? |
| [`ai-crawler-checker`](#ai-crawler-checker) | Reports which AI crawlers your robots.txt actually allows or blocks | Is ChatGPT allowed to crawl my site? |
| [`ai-visibility-checker`](#ai-visibility-checker) | Asks an assistant your category's buying questions and checks if you are cited | Does ChatGPT recommend my site? |

### Technical SEO audit

| Tool | What it does | The question it answers |
|---|---|---|
| [`seo-audit`](#seo-audit) | Full on-page audit across structure, metadata and accessibility | Audit my website's SEO |
| [`meta-title-checker`](#meta-title-checker) | Measures title tags in rendered pixel width, not characters | Is my title tag too long? |
| [`meta-description-checker`](#meta-description-checker) | Same pixel measurement for descriptions, desktop and mobile | How long should a meta description be? |
| [`heading-structure-checker`](#heading-structure-checker) | Checks H1 to H6 hierarchy and question-form headings | Is my heading structure correct? |
| [`broken-link-checker`](#broken-link-checker) | Finds dead internal and external links with the cause of each | Find broken links on my site |
| [`sitemap-checker`](#sitemap-checker) | Compares your sitemap against what actually exists | Is my sitemap correct? |
| [`robots-txt-generator`](#robots-txt-generator) | Writes a correct robots.txt including AI crawler rules | Write a robots.txt for my site |
| [`alt-text-generator`](#alt-text-generator) | Suggests accessible alt text for every image on a page | Write alt text for my images |

### Structured data

| Tool | What it does | The question it answers |
|---|---|---|
| [`schema-markup-generator`](#schema-markup-generator) | Generates validated JSON-LD from page content | Generate JSON-LD for my page |
| [`schema-validator`](#schema-validator) | Validates existing JSON-LD against schema.org and checks plausibility | Is my structured data valid? |
| [`faq-schema-generator`](#faq-schema-generator) | Turns a page's headings into valid FAQPage schema | Add FAQ schema to my page |
| [`event-jsonld-checker`](#event-jsonld-checker) | Checks basic Event JSON-LD fields and date ordering in a local file | Did I miss a field before publishing an event? |

### Content and keywords

| Tool | What it does | The question it answers |
|---|---|---|
| [`keyword-cluster-tool`](#keyword-cluster-tool) | Groups a keyword list into intent-based clusters | Group these keywords by intent |
| [`content-brief-generator`](#content-brief-generator) | Keyword, intent, outline, entities and questions in one brief | Write a content brief for this keyword |
| [`blog-outline-generator`](#blog-outline-generator) | Full article outline built against the live SERP | Outline an article about this |
| [`internal-link-suggester`](#internal-link-suggester) | Proposes internal links between your existing pages by topic | How should I internally link? |

---

## Quick start

**Requirements:** Node.js 18 or newer. Nothing else. There is no `npm install` step because there is nothing to install.

```bash
git clone https://github.com/4mmar1mtiaz/SEO-tools-by-Ammar-Imtiaz.git
cd SEO-tools-by-Ammar-Imtiaz
```

**Try any tool with no key:**

```bash
node tools/aeo-score.js --demo
```

**Run it against a real site.** Several tools (`seo-audit`, `broken-link-checker`, `sitemap-checker`, `ai-crawler-checker`) fetch pages directly and need no key at all:

```bash
node tools/seo-audit.js https://example.com
node tools/ai-crawler-checker.js https://example.com
node tools/broken-link-checker.js https://example.com
```

The tools that write copy or reason about content want a model key. Set one:

```bash
export ANTHROPIC_API_KEY=sk-ant-...
# or
export OPENAI_API_KEY=sk-...
# or
export GEMINI_API_KEY=...
```

**Get an HTML report** you can send to a client:

```bash
node tools/seo-audit.js https://example.com --html
```

`--help` and `--demo` work on every tool.

---

## The tools in detail

### Answer engine and AI search

#### `aeo-score`
*AEO checker.* Scores a site out of 100 on a deterministic rubric across four areas: whether answer engines can access it, whether `llms.txt` is present and correct, whether the entity is clearly established, and whether the content is actually answerable in the form assistants quote. Deterministic matters here, because a score that moves when you rerun it tells you nothing about your site.

```bash
node tools/aeo-score.js https://example.com
```

#### `llms-txt-generator`
*llms.txt generator.* Crawls a site and builds both `llms.txt` and `llms-full.txt`. The `llms.txt` standard is the robots.txt of answer engines: a plain markdown file telling models what your site is, what matters on it, and where the canonical version of each thing lives.

```bash
node tools/llms-txt-generator.js https://example.com
```

#### `llms-txt-validator`
*llms.txt validator.* Checks an existing file for the things that quietly break it: relative URLs where absolute are required, missing required sections, malformed structure, and links that no longer resolve.

#### `ai-crawler-checker`
*AI crawler robots.txt check.* Tests your robots.txt against GPTBot, ClaudeBot, PerplexityBot, Google-Extended, CCBot and more, and tells you what each rule actually means in practice. Plenty of sites block the crawler that feeds the assistant they want to be recommended by, usually by copying a robots.txt from somewhere else.

```bash
node tools/ai-crawler-checker.js https://example.com
```

#### `ai-visibility-checker`
*ChatGPT visibility checker.* Generates the buying questions people in your category actually ask, puts them to an assistant, and reports whether your brand shows up in the answers and in what terms. Rank tracking for the box that replaced ten blue links.

### Technical SEO

#### `seo-audit`
*Free SEO audit tool.* Crawls a site and produces a deduction list across structure, metadata and accessibility. Runs entirely from your machine, no third-party API, no crawl credits.

```bash
node tools/seo-audit.js https://example.com --html
```

#### `meta-title-checker`
*Meta title length checker.* Measures title tags in rendered pixel width rather than character count. This is the check almost every tool gets wrong: Google truncates on pixels, and a 55-character title in a wide typeface can truncate while a 62-character one does not.

#### `meta-description-checker`
*Meta description length.* The same pixel measurement applied to descriptions, reported separately for desktop and mobile because the limits are not the same.

#### `heading-structure-checker`
*Heading structure SEO.* Checks the H1 to H6 hierarchy for skipped levels and multiple H1s, then flags where a question-form heading would make the section quotable by an answer engine.

#### `broken-link-checker`
*Broken link checker.* Crawls every page and reports internal and external dead links with the specific cause of each, plus a suggested fix. Not just a 404 list.

```bash
node tools/broken-link-checker.js https://example.com
```

#### `sitemap-checker`
*Sitemap checker.* Compares what your sitemap claims against what actually exists, and surfaces the drift: dead entries, redirect chains, and live pages that were never listed.

#### `robots-txt-generator`
*robots.txt generator.* Writes a correct robots.txt for your site, including explicit rules for AI crawlers so the decision to allow or block them is one you made on purpose.

#### `alt-text-generator`
*Alt text generator.* Parses a page's HTML for images and suggests descriptive alt text for each one. Fixes an accessibility failure and an image search gap in the same pass.

### Structured data

#### `schema-markup-generator`
*Schema markup generator.* Reads page content and generates the appropriate JSON-LD (Organization, Article, Breadcrumb, LocalBusiness and more), validated against schema.org before it hands it to you.

#### `schema-validator`
*Schema validator.* Validates the JSON-LD already on a page against schema.org requirements, then goes further and checks whether the values are plausible for the page they are on. Valid markup that describes the wrong thing still passes most validators.

```bash
node tools/schema-validator.js https://example.com
```

#### `faq-schema-generator`
*FAQ schema generator.* Extracts question and answer pairs from a page's existing headings and body, and emits valid FAQPage JSON-LD.

#### `event-jsonld-checker`
*Local event markup check.* Reads raw JSON-LD for Event, EducationEvent or ConferenceEvent without hitting a website or API. Checks names, locations, online attendance locations, date formatting and order, and mixed schedule and date fields. This is a preflight check, not full schema or rich-result validation.

```bash
node tools/event-jsonld-checker.mjs event.json
```

Use JSON saved from your event editor, such as [Digital Scholar’s Event Schema Generator](https://digitalscholar.in/event-schema-generator/). The command exits with 0 on pass, 1 if markup checks fail and 2 if the file cannot be read or parsed.

### Content and keywords

#### `keyword-cluster-tool`
*Keyword clustering tool.* Groups a keyword list into intent-based clusters (BOFU, MOFU, TOFU) so you build one page per intent instead of five pages fighting each other.

#### `content-brief-generator`
*SEO content brief template.* Produces a brief with the target keyword, the intent behind it, an H2 outline, the entities to cover and the questions to answer.

#### `blog-outline-generator`
*Blog post outline generator.* Builds a full article outline from a target keyword by looking at what currently ranks and where the gaps are.

#### `internal-link-suggester`
*Internal linking tool.* Reads your existing pages and proposes specific internal links between them by topic, with the anchor text to use. Internal linking is the highest-leverage on-page work most sites never do.

---

## SEO-Powerhouse: the curated open-source library

Alongside the 20 original tools, this repo carries `SEO-Powerhouse/`, a curated collection of established open-source SEO software worth knowing about. Different scope, different licenses, all credited to their authors.

**Technical SEO and auditing**
- **SEOnaut** is an open-source SEO auditing tool that analyses sites for ranking issues.
- **python-seo-analyzer** combines technical SEO with generative engine optimization checks.
- **SEOMacroscope** is a broken link checker and site scanner for Windows.
- **seo-audits-toolkit (OSAT)** is a web app bundling free SEO utilities.
- **EcommerceTools** is a data science toolkit for ecommerce, marketing and SEO analysis.
- **contentswift** does content research and keyword insight.
- **gego** is an open-source GEO tracker that works across LLMs.
- **seo_optimizer** is an AI-powered content optimizer and analyser.
- **seord** is a rich-text SEO analysis library.

**Rank tracking (SERP)**
- **serpbear** is open-source rank tracking and keyword research.
- **serposcope** is a self-hosted search engine rank checker.
- **SerpScrap**, **serpextract** and **serp** scrape and parse search results.

**Crawlers, sitemaps and scrapers**
- **siteone-crawler** analyses, clones and converts sites for security, performance and SEO.
- **seo-tools-api** is a NestJS collection of SEO tools and APIs.
- **free-sitemap-generator** is an async XML sitemap generator.
- **sitemap-generator** crawls a site synchronously and writes a sitemap.
- **robotstxt** is Google's own robots.txt parser and matcher.

---

## How the `tools/` scripts work

Every one of the 20 follows the same contract:

- **One file.** Copy a single `.js` out of `tools/` and it still runs. Nothing here imports anything else here.
- **Zero dependencies.** Node built-ins only. No `node_modules`, no install step, no supply chain.
- **No key for the crawl tools.** Anything that only needs to fetch pages (`seo-audit`, `broken-link-checker`, `sitemap-checker`, `ai-crawler-checker`, `meta-title-checker`) runs with no API key at all.
- **Bring your own key elsewhere.** Anthropic, OpenAI or Google. One environment variable, and your data goes to that provider and nowhere else.
- **Demo mode.** `--demo` runs on sample data with no key and no network, so you can see the output before deciding.
- **HTML reports.** `--html` writes a self-contained report you can send to a client.
- **Honest degradation.** Tools that want live web search say so at runtime rather than inventing sources.

---

## FAQ

**What is llms.txt and do I need one?**
`llms.txt` is a markdown file at the root of your domain that tells large language models what your site is and which pages carry the canonical version of each thing. It is to answer engines roughly what robots.txt is to crawlers. It is not yet a ranking factor in any confirmed sense, it is cheap to add, and it is one of the few levers you control directly. Use `llms-txt-generator` to build one and `llms-txt-validator` to check it.

**What is the difference between AEO, GEO and SEO?**
SEO optimises for a ranked list of links. AEO (answer engine optimization) optimises for being quoted inside an assistant's answer. GEO (generative engine optimization) is the same idea under a different name. In practice they overlap heavily: clean structure, clear entity signals, crawler access and answerable content serve all three. The difference is that AEO and GEO care about being cited without a click, so `ai-visibility-checker` measures something rank tracking cannot see.

**Is ChatGPT allowed to crawl my site?**
Depends entirely on your robots.txt. GPTBot, ClaudeBot, PerplexityBot, Google-Extended and CCBot are separate user agents with separate rules, and blocking one does not block the others. Run `ai-crawler-checker` against your domain to see exactly which are allowed.

**Are these tools free?**
Yes. MIT licensed, no signup, no seat pricing. The crawl-based tools cost nothing at all to run. The ones that call a model cost whatever your provider charges for the tokens, usually a fraction of a cent per run.

**Do I need an API key?**
Not for the crawlers, and not for demo mode on anything. You need one only for the tools that reason about content: schema generation, alt text, content briefs, keyword clustering and AI visibility.

**Why measure title tags in pixels instead of characters?**
Because Google truncates on rendered width, not character count. "Illinois" and "MMMMMMMM" are both eight characters and nowhere near the same width. Character-count checkers pass titles that truncate in the SERP and fail titles that do not.

**Will these replace Ahrefs or Semrush?**
No. Those are index products, and their value is the crawl data behind them, which no single file can reproduce. These cover the on-site work you can do without an index: audits, structured data, internal linking, crawler access, and the entire AEO surface those tools barely touch.

**Can I use these commercially?**
Yes, MIT license. Run them for clients, fold them into your own product, rename them. Attribution is appreciated and not required. The `SEO-Powerhouse` collection carries each project's own license, so check those individually.

**Why command line instead of a web app?**
No server, no rate limits, no pricing page, no logs of your client's site sitting on my infrastructure. It also means these still work in five years whether or not I am maintaining them.

---

## Contributing

Issues and pull requests welcome. If a tool reports something wrong, open an issue with the URL and the output and I will look at it. If you build a twenty-first tool that fits the same one-file zero-dependency contract, send it over.

---

## More tools

- [Research_Tools](https://github.com/4mmar1mtiaz/Research_Tools) is 20 market research and idea validation tools, same format.
- [Content-Agent-Helpers](https://github.com/4mmar1mtiaz/Content-Agent-Helpers) is 20 ad copy, creative and brand tools, same format.

---

## About

Built by **Ammar Imtiaz**, who builds software for government contracting, SEO and marketing automation.

- Website: [www.ammarimtiaz.com](https://www.ammarimtiaz.com)
- LinkedIn: [linkedin.com/in/ammarimtiaz](https://www.linkedin.com/in/ammarimtiaz/)
- GitHub: [github.com/4mmar1mtiaz](https://github.com/4mmar1mtiaz)

If one of these saved you a client call, star the repo so the next person finds it.

MIT License on the `tools/` directory. Do what you like with it.
