import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { detectType, summarize } from "./parsers.js";
import { catalogPath, ensureWorkspace, readJson, writeJson } from "./paths.js";

const TEXT_TYPES = new Set(["csv", "json", "gpx", "tcx", "xml", "apple-health", "markdown", "text", "unknown"]);
const MAX_READ_BYTES = 50 * 1024 * 1024; // 50 MB cap per file for summarization
const SKIP_DIRS = new Set(["node_modules", ".git", ".patient_x"]);

function* walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      yield* walk(full);
    } else if (entry.isFile()) {
      yield full;
    }
  }
}

function readCapped(file, size) {
  if (size <= MAX_READ_BYTES) return fs.readFileSync(file);
  const fd = fs.openSync(file, "r");
  try {
    const buf = Buffer.alloc(MAX_READ_BYTES);
    fs.readSync(fd, buf, 0, MAX_READ_BYTES, 0);
    return buf;
  } finally {
    fs.closeSync(fd);
  }
}

export function catalogFile(file, root) {
  const stat = fs.statSync(file);
  const rel = path.relative(root, file);
  const entry = {
    path: rel,
    bytes: stat.size,
    modified: stat.mtime.toISOString(),
  };

  let content = null;
  const buf = readCapped(file, stat.size);
  entry.sha256 = crypto.createHash("sha256").update(buf).digest("hex").slice(0, 16);

  const preliminaryType = detectType(file, null);
  if (TEXT_TYPES.has(preliminaryType)) {
    content = buf.toString("utf8");
  }
  entry.type = detectType(file, content);
  entry.summary = summarize(entry.type, content ?? "");
  return entry;
}

export function buildCatalog(dataDir, root = process.cwd()) {
  const abs = path.resolve(root, dataDir);
  if (!fs.existsSync(abs)) throw new Error(`data directory not found: ${abs}`);
  const files = [...walk(abs)];
  const entries = [];
  const errors = [];
  for (const file of files) {
    try {
      entries.push(catalogFile(file, root));
    } catch (err) {
      errors.push({ path: path.relative(root, file), error: err.message });
    }
  }
  const catalog = {
    version: 1,
    createdAt: new Date().toISOString(),
    dataDir: path.relative(root, abs) || ".",
    fileCount: entries.length,
    files: entries.sort((a, b) => a.path.localeCompare(b.path)),
    errors,
  };
  ensureWorkspace(root);
  writeJson(catalogPath(root), catalog);
  return catalog;
}

export function loadCatalog(root = process.cwd()) {
  const catalog = readJson(catalogPath(root));
  if (!catalog) {
    throw new Error(`no catalog found — run "patient-x catalog <data-dir>" first`);
  }
  return catalog;
}
