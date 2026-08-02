# patient_x

Examine one person's medical and fitness data and provide guidance.

`patient-x` is an npx-runnable CLI that catalogs your health/fitness data files, anonymizes personal identifiers locally, and then asks one or more AI providers for analysis and guidance — including adversarial and round-robin collaboration between AIs. All parsing and anonymization happens on your machine; only the anonymized context is sent to the provider(s) you choose.

# Features

* catalog and parse a variety of data and create metadata
  * CSV/TSV, JSON, GPX, TCX, Apple Health exports (XML), Markdown/text; FIT and PDF are cataloged by metadata
  * per-file summaries: column statistics, record counts, date ranges, heart-rate/elevation ranges
* npx runnable — `npx patient-x` (or `npm install -g .` from a checkout)
* use one or more AI tools to give varied feedback
  * Anthropic (official SDK) — API key **or** local OAuth credentials (`ant auth login` profile or Claude Code's `~/.claude/.credentials.json`)
  * OpenAI and Google Gemini via API keys
* anonymize data prior to getting inference
  * emails, phone numbers, SSNs, labeled MRN/member/policy IDs, DOBs, street addresses, precise GPS coordinates, and any names you register
  * deterministic placeholder tokens (`[NAME_1]`, `[EMAIL_1]`, …) with the reverse map kept only in `./.patient_x/redaction-map.json`
* store AI analyses — every run is saved under `./.patient_x/analyses/` with full transcripts
* adversarial and round-robin AI collaboration
  * **round-robin**: each provider revises the previous provider's analysis; the last one synthesizes
  * **adversarial**: one provider drafts, a second attacks the draft, then the findings are reconciled into a final analysis

## Quick start

```sh
# 1. Catalog your data directory (fully local)
npx patient-x catalog ./my-health-data

# 2. Register your name(s) so they get redacted
npx patient-x identity add "Jane Doe"

# 3. Preview what redaction does (fully local)
npx patient-x anonymize --file ./my-health-data/notes.md

# 4. Check which AI providers are configured
npx patient-x providers

# 5. Get an analysis from one provider
npx patient-x analyze -p anthropic -f ./my-health-data/labs.json

# 6. Let two AIs collaborate
npx patient-x collab -m adversarial -p anthropic -p openai
npx patient-x collab -m round-robin  -p anthropic -p gemini -q "Focus on cardiovascular trends"

# 7. Browse stored analyses
npx patient-x analyses list
npx patient-x analyses show <id>
```

Try it immediately with the bundled fake data: `node bin/patient-x.js catalog sample-data`.

## Commands

| Command | Description |
|---|---|
| `catalog <data-dir>` | Scan a directory, parse each file, and write a metadata catalog to `.patient_x/catalog.json` |
| `identity add <name...>` | Register names to redact before any inference |
| `anonymize [--text <s> \| --file <f>]` | Preview PII redaction locally (defaults to previewing the catalog) |
| `providers` | Show provider credential status |
| `analyze [-p provider] [-q prompt] [-f file...]` | Anonymize context and get a single AI analysis |
| `collab [-m mode] [-p provider...] [-q prompt] [-f file...]` | Multi-AI collaboration: `round-robin` (default) or `adversarial` |
| `analyses [list \| show <id>]` | Browse stored analyses and transcripts |

## Credentials

| Provider | Resolution order |
|---|---|
| `anthropic` | `ANTHROPIC_API_KEY` → `ANTHROPIC_AUTH_TOKEN` → `ant auth login` profile → Claude Code local OAuth (`~/.claude/.credentials.json`) |
| `openai` | `OPENAI_API_KEY` |
| `gemini` | `GEMINI_API_KEY` or `GOOGLE_API_KEY` |

Default models can be overridden with `PATIENT_X_ANTHROPIC_MODEL`, `PATIENT_X_OPENAI_MODEL`, and `PATIENT_X_GEMINI_MODEL`.

## Privacy model

* Parsing, cataloging, and anonymization are entirely local.
* Only anonymized catalog metadata (and any files you explicitly pass with `-f`, also anonymized) is sent to providers.
* GPS coordinates are excluded from GPX summaries; precise lat/lon pairs in text are redacted.
* `./.patient_x/` holds the catalog, the redaction map (the only way to reverse tokens), and stored analyses. It is gitignored — **never commit or share it**.
* This tool is not a medical device and its output is not medical advice; discuss findings with a clinician.

## Development

```sh
npm install
npm test          # node:test unit tests for parsers and the anonymizer
node bin/patient-x.js help
```
