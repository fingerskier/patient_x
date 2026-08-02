import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";

const DEFAULT_MODEL = process.env.PATIENT_X_ANTHROPIC_MODEL || "claude-opus-5";

// Local OAuth credentials written by Claude Code / the `ant` CLI.
function localOauthToken() {
  const candidates = [path.join(os.homedir(), ".claude", ".credentials.json")];
  for (const file of candidates) {
    try {
      const creds = JSON.parse(fs.readFileSync(file, "utf8"));
      const token = creds?.claudeAiOauth?.accessToken;
      if (token) return token;
    } catch {
      // ignore — file absent or unreadable
    }
  }
  return null;
}

export function credentialSource() {
  if (process.env.ANTHROPIC_API_KEY) return "ANTHROPIC_API_KEY";
  if (process.env.ANTHROPIC_AUTH_TOKEN) return "ANTHROPIC_AUTH_TOKEN";
  // The SDK also resolves `ant auth login` profiles on its own.
  const profileDir =
    process.env.ANTHROPIC_CONFIG_DIR || path.join(os.homedir(), ".config", "anthropic");
  if (fs.existsSync(path.join(profileDir, "credentials"))) return "anthropic profile (oauth)";
  if (localOauthToken()) return "~/.claude/.credentials.json (oauth)";
  return null;
}

function makeClient() {
  if (process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN) {
    return new Anthropic();
  }
  const token = localOauthToken();
  if (token) return new Anthropic({ authToken: token });
  // Fall through to the SDK's own resolution (ant auth profiles).
  return new Anthropic();
}

export const anthropicProvider = {
  name: "anthropic",
  model: DEFAULT_MODEL,
  available() {
    const source = credentialSource();
    return { ok: Boolean(source), source };
  },
  async complete({ system, messages, maxTokens = 8192 }) {
    const client = makeClient();
    const response = await client.messages.create({
      model: DEFAULT_MODEL,
      max_tokens: maxTokens,
      system,
      messages,
    });
    if (response.stop_reason === "refusal") {
      const why = response.stop_details?.explanation || "safety classifiers declined the request";
      throw new Error(`anthropic refused the request: ${why}`);
    }
    const text = response.content
      .filter((b) => b.type === "text")
      .map((b) => b.text)
      .join("\n");
    return { text, model: response.model, usage: response.usage };
  },
};
