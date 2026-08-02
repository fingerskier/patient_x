// PII anonymization applied before any data leaves the machine.
// Replacements are deterministic placeholder tokens; the value->token
// mapping is stored locally in .patient_x/redaction-map.json so results
// can be de-referenced by the owner (that file must never be shared).

import { identityPath, readJson, redactionMapPath, writeJson } from "./paths.js";

const PATTERNS = [
  { label: "EMAIL", re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g },
  { label: "SSN", re: /\b\d{3}-\d{2}-\d{4}\b/g },
  { label: "PHONE", re: /\b(?:\+?1[-. ]?)?\(?\d{3}\)?[-. ]\d{3}[-. ]\d{4}\b/g },
  // labeled identifiers: "MRN: 123456", "Member ID 98765", "Patient ID: X"
  { label: "ID", re: /\b(?:MRN|medical record(?: number)?|member id|patient id|policy(?: number| no\.?)?|account(?: number| no\.?)?)\s*[:#]?\s*[A-Za-z0-9-]{4,}/gi },
  // labeled date of birth: "DOB: 1980-04-02", "Date of Birth: 04/02/1980"
  { label: "DOB", re: /\b(?:DOB|date of birth|birth ?date)\s*[:#]?\s*[0-9/.-]{6,10}/gi },
  // street addresses: "123 Main St", "42 Oak Avenue Apt 3"
  { label: "ADDRESS", re: /\b\d{1,6}\s+(?:[A-Z][A-Za-z]*\s){1,3}(?:St|Street|Ave|Avenue|Blvd|Boulevard|Rd|Road|Ln|Lane|Dr|Drive|Ct|Court|Way|Pl|Place)\b\.?(?:\s*(?:Apt|Suite|Unit|#)\s*\w+)?/g },
  // precise GPS coordinate pairs (lat, lon with 4+ decimal places)
  { label: "GEO", re: /-?\d{1,3}\.\d{4,}\s*,\s*-?\d{1,3}\.\d{4,}/g },
];

// Extract the bare value out of labeled matches so it can be redacted
// even where it appears without its label (e.g. a DOB date showing up in
// derived metadata like a catalog's dateRange).
const VALUE_EXTRACTORS = [
  { label: "DOB", re: /\b(?:DOB|date of birth|birth ?date)\s*[:#]?\s*([0-9/.-]{6,10})/gi },
  { label: "ID", re: /\b(?:MRN|medical record(?: number)?|member id|patient id|policy(?: number| no\.?)?|account(?: number| no\.?)?)\s*[:#]?\s*([A-Za-z0-9-]{4,})/gi },
];

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export class Anonymizer {
  constructor({ names = [], map = {} } = {}) {
    // map: original value -> token
    this.map = { ...map };
    this.counters = {};
    for (const token of Object.values(this.map)) {
      const m = token.match(/^\[([A-Z]+)_(\d+)\]$/);
      if (m) this.counters[m[1]] = Math.max(this.counters[m[1]] || 0, Number(m[2]));
    }
    this.names = names.filter(Boolean);
    // sensitive literal values learned from labeled matches (label -> Set of values)
    this.literals = new Map();
  }

  // Pre-pass: scan text for labeled PII and remember the bare values so
  // they get redacted everywhere, labeled or not. Call before redact()
  // when the same values may appear in multiple places.
  learn(text) {
    if (!text) return;
    for (const { label, re } of VALUE_EXTRACTORS) {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(text)) !== null) {
        if (!this.literals.has(label)) this.literals.set(label, new Set());
        this.literals.get(label).add(m[1]);
      }
    }
  }

  token(label, value) {
    if (this.map[value]) return this.map[value];
    this.counters[label] = (this.counters[label] || 0) + 1;
    const t = `[${label}_${this.counters[label]}]`;
    this.map[value] = t;
    return t;
  }

  redact(text) {
    if (!text) return text;
    let out = text;
    // known names first (case-insensitive, whole words)
    for (const name of this.names) {
      const re = new RegExp(`\\b${escapeRegex(name)}\\b`, "gi");
      out = out.replace(re, () => this.token("NAME", name.toLowerCase()));
    }
    for (const { label, re } of PATTERNS) {
      out = out.replace(re, (match) => this.token(label, match));
    }
    // learned bare values (longest first so substrings don't clobber)
    const learned = [...this.literals.entries()]
      .flatMap(([label, values]) => [...values].map((value) => ({ label, value })))
      .sort((a, b) => b.value.length - a.value.length);
    for (const { label, value } of learned) {
      const re = new RegExp(escapeRegex(value), "g");
      out = out.replace(re, () => this.token(label, `value:${value}`));
    }
    return out;
  }

  redactDeep(value) {
    if (typeof value === "string") return this.redact(value);
    if (Array.isArray(value)) return value.map((v) => this.redactDeep(v));
    if (value && typeof value === "object") {
      const out = {};
      for (const [k, v] of Object.entries(value)) out[this.redact(k)] = this.redactDeep(v);
      return out;
    }
    return value;
  }
}

export function loadIdentity(root = process.cwd()) {
  const identity = readJson(identityPath(root), {});
  const envNames = (process.env.PATIENT_X_NAMES || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return { names: [...new Set([...(identity.names || []), ...envNames])] };
}

export function saveIdentityNames(names, root = process.cwd()) {
  const identity = readJson(identityPath(root), {});
  identity.names = [...new Set([...(identity.names || []), ...names])];
  writeJson(identityPath(root), identity);
  return identity;
}

export function createAnonymizer(root = process.cwd(), extraNames = []) {
  const { names } = loadIdentity(root);
  const map = readJson(redactionMapPath(root), {});
  return new Anonymizer({ names: [...names, ...extraNames], map });
}

export function persistMap(anonymizer, root = process.cwd()) {
  writeJson(redactionMapPath(root), anonymizer.map);
}
