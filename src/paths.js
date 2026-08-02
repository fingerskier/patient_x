import fs from "node:fs";
import path from "node:path";

export const WORKSPACE_DIR = ".patient_x";

export function workspaceDir(root = process.cwd()) {
  return path.join(root, WORKSPACE_DIR);
}

export function ensureWorkspace(root = process.cwd()) {
  const dir = workspaceDir(root);
  fs.mkdirSync(path.join(dir, "analyses"), { recursive: true });
  return dir;
}

export function catalogPath(root = process.cwd()) {
  return path.join(workspaceDir(root), "catalog.json");
}

export function redactionMapPath(root = process.cwd()) {
  return path.join(workspaceDir(root), "redaction-map.json");
}

export function identityPath(root = process.cwd()) {
  return path.join(workspaceDir(root), "identity.json");
}

export function analysesDir(root = process.cwd()) {
  return path.join(workspaceDir(root), "analyses");
}

export function readJson(file, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}

export function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + "\n");
}
