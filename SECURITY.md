# Security Policy

## Reporting a vulnerability

Please report vulnerabilities privately via GitHub private vulnerability
reporting — this repository's **Security** tab → **Report a vulnerability** —
rather than opening a public issue. You should get a response within a week.
(This works in any copy of this template, provided the owner has enabled
private vulnerability reporting in the repository's security settings.)

Redaction gaps (personal data that survives anonymization) may be filed as
public [redaction gap issues](.github/ISSUE_TEMPLATE/redaction_gap.yml) —
**using invented values only** — or privately if you prefer.

## Scope and threat model

patient-x handles medical and fitness data, so privacy bugs are security bugs.
In scope:

- Personal identifiers reaching an AI provider un-redacted (redaction gaps,
  ordering bugs between `learn()`/`redact()`, catalog summaries leaking raw values)
- Any parsing/cataloging/anonymization code path making a network request
- `.patient_x/` contents (redaction map, catalogs, analyses) being written
  outside the workspace directory or leaked into provider payloads
- Credential handling — API keys or OAuth tokens being logged, stored in
  analyses, or sent to the wrong host

## Known limitations (not vulnerabilities)

- Anonymization is best-effort, pattern-based redaction. It is **not** a
  certified de-identification method (e.g. HIPAA Safe Harbor) and free-text
  can always contain identifiers no pattern anticipates. Reports that merely
  restate this are appreciated but expected; reports of *specific, common
  formats* that slip through are actionable and welcome.
- Providers receive whatever survives redaction. Choose providers you trust
  with anonymized health context.

## Supported versions

Only the latest release / `main` branch receives fixes.
