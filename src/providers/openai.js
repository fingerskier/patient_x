const DEFAULT_MODEL = process.env.PATIENT_X_OPENAI_MODEL || "gpt-4o";
const BASE_URL = process.env.OPENAI_BASE_URL || "https://api.openai.com/v1";

export const openaiProvider = {
  name: "openai",
  model: DEFAULT_MODEL,
  available() {
    return { ok: Boolean(process.env.OPENAI_API_KEY), source: process.env.OPENAI_API_KEY ? "OPENAI_API_KEY" : null };
  },
  async complete({ system, messages, maxTokens = 8192 }) {
    const res = await fetch(`${BASE_URL}/chat/completions`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: DEFAULT_MODEL,
        max_tokens: maxTokens,
        messages: [...(system ? [{ role: "system", content: system }] : []), ...messages],
      }),
    });
    if (!res.ok) {
      throw new Error(`openai request failed (${res.status}): ${(await res.text()).slice(0, 300)}`);
    }
    const data = await res.json();
    return { text: data.choices?.[0]?.message?.content ?? "", model: data.model, usage: data.usage };
  },
};
