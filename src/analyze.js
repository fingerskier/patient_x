import fs from "node:fs";
import path from "node:path";
import { loadCatalog } from "./catalog.js";
import { createAnonymizer, persistMap } from "./anonymize.js";
import { saveAnalysis } from "./store.js";

export const SYSTEM_PROMPT = [
  "You are a careful health-data analyst reviewing one person's anonymized medical and fitness data.",
  "You are given catalog metadata (file summaries, column statistics, date ranges) and sometimes anonymized file contents.",
  "Provide practical, evidence-aware guidance: trends, anomalies, correlations worth checking, and lifestyle observations.",
  "Be clear about uncertainty and data limitations. You are not the person's physician; flag anything that warrants professional medical attention rather than diagnosing.",
  "Personal identifiers appear as placeholder tokens like [NAME_1] or [EMAIL_1] — leave them as-is.",
].join(" ");

const DEFAULT_PROMPT =
  "Review this person's health and fitness data. Summarize the overall picture, call out notable trends or anomalies, and suggest concrete, prioritized guidance.";

const MAX_FILE_CHARS = 60_000;

const LEARN_CAP_BYTES = 512 * 1024;

// Re-read cataloged text files (capped) so the anonymizer's learn pass sees
// labeled PII whose bare values may have leaked into catalog summaries.
function readCatalogSources(catalog, root) {
  const chunks = [];
  for (const entry of catalog.files || []) {
    if (["fit", "pdf", "unknown"].includes(entry.type)) continue;
    try {
      const abs = path.resolve(root, entry.path);
      if (fs.statSync(abs).size > LEARN_CAP_BYTES * 4) continue;
      chunks.push(fs.readFileSync(abs, "utf8").slice(0, LEARN_CAP_BYTES));
    } catch {
      // file moved since cataloging — skip
    }
  }
  return chunks.join("\n");
}

export function buildContext({ files = [], root = process.cwd() } = {}) {
  const catalog = loadCatalog(root);
  const anonymizer = createAnonymizer(root);

  // Read everything first and let the anonymizer learn labeled PII values
  // (DOB dates, MRNs, ...) across the whole corpus, so bare occurrences —
  // e.g. a DOB surfacing in a catalog dateRange — are redacted too.
  const fileContents = [];
  for (const rel of files) {
    const abs = path.resolve(root, rel);
    if (!fs.existsSync(abs)) throw new Error(`file not found: ${rel}`);
    let content = fs.readFileSync(abs, "utf8");
    if (content.length > MAX_FILE_CHARS) {
      content =
        content.slice(0, MAX_FILE_CHARS) +
        `\n... [truncated: ${content.length - MAX_FILE_CHARS} more characters]`;
    }
    fileContents.push({ rel, content });
    anonymizer.learn(content);
  }
  const catalogSourceText = readCatalogSources(catalog, root);
  anonymizer.learn(catalogSourceText);

  const sections = [];
  sections.push(
    "## Data catalog\n```json\n" +
      JSON.stringify(anonymizer.redactDeep(catalog), null, 2) +
      "\n```",
  );
  for (const { rel, content } of fileContents) {
    sections.push(`## File: ${rel}\n\`\`\`\n${anonymizer.redact(content)}\n\`\`\``);
  }

  persistMap(anonymizer, root);
  return { context: sections.join("\n\n"), catalog, anonymizer };
}

export async function runAnalysis({ provider, prompt, files = [], root = process.cwd(), onProgress = () => {} }) {
  const { context } = buildContext({ files, root });
  const userPrompt = prompt || DEFAULT_PROMPT;

  onProgress(`querying ${provider.name} (${provider.model})...`);
  const result = await provider.complete({
    system: SYSTEM_PROMPT,
    messages: [{ role: "user", content: `${userPrompt}\n\n${context}` }],
  });

  const saved = saveAnalysis(
    {
      createdAt: new Date().toISOString(),
      mode: "single",
      prompt: userPrompt,
      providers: [{ name: provider.name, model: result.model }],
      includedFiles: files,
      result: result.text,
    },
    root,
  );
  return { ...saved, text: result.text };
}
