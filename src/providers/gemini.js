const DEFAULT_MODEL = process.env.PATIENT_X_GEMINI_MODEL || "gemini-2.5-pro";
const BASE_URL = process.env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com/v1beta";

export const geminiProvider = {
  name: "gemini",
  model: DEFAULT_MODEL,
  available() {
    const key = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
    return { ok: Boolean(key), source: key ? (process.env.GEMINI_API_KEY ? "GEMINI_API_KEY" : "GOOGLE_API_KEY") : null };
  },
  async complete({ system, messages, maxTokens = 8192 }) {
    const key = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
    const contents = messages.map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }],
    }));
    const res = await fetch(`${BASE_URL}/models/${DEFAULT_MODEL}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
        contents,
        generationConfig: { maxOutputTokens: maxTokens },
      }),
    });
    if (!res.ok) {
      throw new Error(`gemini request failed (${res.status}): ${(await res.text()).slice(0, 300)}`);
    }
    const data = await res.json();
    const text = (data.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("");
    return { text, model: DEFAULT_MODEL, usage: data.usageMetadata };
  },
};
