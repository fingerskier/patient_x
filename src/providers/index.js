import { anthropicProvider } from "./anthropic.js";
import { openaiProvider } from "./openai.js";
import { geminiProvider } from "./gemini.js";

export const PROVIDERS = {
  anthropic: anthropicProvider,
  openai: openaiProvider,
  gemini: geminiProvider,
};

export function getProvider(name) {
  const provider = PROVIDERS[name];
  if (!provider) {
    throw new Error(`unknown provider "${name}" (available: ${Object.keys(PROVIDERS).join(", ")})`);
  }
  return provider;
}

export function availableProviders() {
  return Object.values(PROVIDERS).filter((p) => p.available().ok);
}

export function resolveProviders(names) {
  if (names && names.length > 0) return names.map(getProvider);
  const available = availableProviders();
  if (available.length === 0) {
    throw new Error(
      "no AI providers configured — set ANTHROPIC_API_KEY (or log in with `ant auth login` / Claude Code), OPENAI_API_KEY, or GEMINI_API_KEY",
    );
  }
  return available;
}
