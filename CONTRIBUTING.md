# Contributing to patient-x

Thanks for your interest! This project is small on purpose: a zero-framework
Node CLI with one runtime dependency (`@anthropic-ai/sdk`). Contributions that
keep it that way are the easiest to merge.

## Getting started

```sh
npm install
npm test                      # node:test unit tests
node bin/patient-x.js help    # run the CLI from the checkout
node bin/patient-x.js catalog sample-data   # end-to-end, fully local
```

Requires Node.js ≥ 18.17. No build step; the source in `src/` is what runs.

## Project layout

| Path | Purpose |
|---|---|
| `bin/patient-x.js` | Executable entry point |
| `src/cli.js` | Command parsing and dispatch |
| `src/catalog.js`, `src/parsers.js` | Local file discovery and per-format summarization |
| `src/anonymize.js` | PII redaction (patterns, learned values, registered names) |
| `src/analyze.js`, `src/collaborate.js` | Context building and single/multi-provider runs |
| `src/providers/` | One module per AI provider |
| `src/store.js`, `src/paths.js` | `.patient_x/` workspace persistence |
| `sample-data/` | Invented demo data — must never contain real personal data |

## Adding a parser

Add a `summarizeX(content)` function in `src/parsers.js`, wire it into
`detectType` and `summarize`, and cover it in `test/parsers.test.js`.
Summaries must stay metadata-shaped (counts, ranges, column stats) — never
copy raw personal values into a summary.

## Adding a provider

Add a module in `src/providers/` exporting `{ name, model, available(), complete() }`
(see `openai.js` for the fetch-based shape) and register it in
`src/providers/index.js`. Prefer plain `fetch` over adding an SDK dependency.

## Hard rules

1. **Parsing, cataloging, and anonymization stay 100% local.** The only
   network calls allowed are the provider `complete()` calls, and they must
   only ever receive anonymized context.
2. **No real personal data anywhere** — not in sample data, tests, fixtures,
   issues, or commit messages. Invent values (like "Jane Sample").
3. **Anonymization changes need tests**, including a case proving the new
   pattern does not over-redact ordinary medical values (dates, lab numbers).
4. Run `npm test` before opening a PR; CI runs the suite on Node 18/20/22
   plus a no-network smoke test that fails if sample PII leaks through
   redaction.

## Reporting redaction gaps

If you find personal data that slips through the anonymizer, open a
[redaction gap issue](.github/ISSUE_TEMPLATE/redaction_gap.yml) using
*invented* values of the same shape — never the real value that leaked.
