import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { analysesDir, ensureWorkspace, readJson, writeJson } from "./paths.js";

export function saveAnalysis(record, root = process.cwd()) {
  ensureWorkspace(root);
  const id = `${new Date().toISOString().replace(/[:.]/g, "-")}-${crypto.randomBytes(3).toString("hex")}`;
  const file = path.join(analysesDir(root), `${id}.json`);
  writeJson(file, { id, ...record });
  return { id, file };
}

export function listAnalyses(root = process.cwd()) {
  const dir = analysesDir(root);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => {
      const record = readJson(path.join(dir, f), {});
      return {
        id: record.id || f.replace(/\.json$/, ""),
        createdAt: record.createdAt,
        mode: record.mode,
        providers: record.providers,
        prompt: record.prompt,
      };
    });
}

export function getAnalysis(id, root = process.cwd()) {
  const file = path.join(analysesDir(root), `${id}.json`);
  const record = readJson(file);
  if (!record) throw new Error(`analysis not found: ${id}`);
  return record;
}
