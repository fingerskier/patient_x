// Multi-provider collaboration modes.
//
// round-robin: each provider in turn improves/extends the running analysis;
//              the last provider synthesizes a final answer.
// adversarial: provider A drafts, provider B attacks the draft (errors,
//              unsupported claims, missed signals), then A (or a third
//              provider) reconciles critique into a final analysis.

import { buildContext, SYSTEM_PROMPT } from "./analyze.js";
import { saveAnalysis } from "./store.js";

const DEFAULT_PROMPT =
  "Review this person's health and fitness data. Summarize the overall picture, call out notable trends or anomalies, and suggest concrete, prioritized guidance.";

async function ask(provider, system, content) {
  const result = await provider.complete({ system, messages: [{ role: "user", content }] });
  return result;
}

export async function runRoundRobin({ providers, prompt, files = [], root = process.cwd(), onProgress = () => {} }) {
  if (providers.length < 2) throw new Error("round-robin collaboration needs at least 2 providers");
  const { context } = buildContext({ files, root });
  const userPrompt = prompt || DEFAULT_PROMPT;
  const transcript = [];

  let current = null;
  for (let i = 0; i < providers.length; i++) {
    const provider = providers[i];
    const isLast = i === providers.length - 1;
    let content;
    if (i === 0) {
      content = `${userPrompt}\n\n${context}`;
    } else {
      content = [
        `${userPrompt}`,
        `Another analyst produced the analysis below. ${
          isLast
            ? "Produce the FINAL analysis: keep what is well-supported, fix what is not, integrate any gaps you find, and present one coherent set of guidance."
            : "Improve it: correct mistakes, add signals it missed, and strengthen the guidance. Return a full revised analysis."
        }`,
        `## Prior analysis\n${current}`,
        context,
      ].join("\n\n");
    }
    onProgress(`round ${i + 1}/${providers.length}: ${provider.name} (${provider.model})...`);
    const result = await ask(provider, SYSTEM_PROMPT, content);
    transcript.push({ step: i + 1, role: isLast ? "synthesize" : i === 0 ? "draft" : "revise", provider: provider.name, model: result.model, text: result.text });
    current = result.text;
  }

  const saved = saveAnalysis(
    {
      createdAt: new Date().toISOString(),
      mode: "round-robin",
      prompt: userPrompt,
      providers: transcript.map((t) => ({ name: t.provider, model: t.model })),
      includedFiles: files,
      transcript,
      result: current,
    },
    root,
  );
  return { ...saved, text: current, transcript };
}

export async function runAdversarial({ providers, prompt, files = [], root = process.cwd(), onProgress = () => {} }) {
  if (providers.length < 2) throw new Error("adversarial collaboration needs at least 2 providers");
  const [author, critic, arbiter = author] = providers;
  const { context } = buildContext({ files, root });
  const userPrompt = prompt || DEFAULT_PROMPT;
  const transcript = [];

  onProgress(`draft: ${author.name} (${author.model})...`);
  const draft = await ask(author, SYSTEM_PROMPT, `${userPrompt}\n\n${context}`);
  transcript.push({ step: 1, role: "draft", provider: author.name, model: draft.model, text: draft.text });

  onProgress(`critique: ${critic.name} (${critic.model})...`);
  const critiqueSystem =
    SYSTEM_PROMPT +
    " You are acting as an adversarial reviewer: your job is to attack the analysis below — find factual errors, unsupported claims, misread data, missed signals, and unsafe or overreaching guidance. Be specific and cite the data.";
  const critique = await ask(
    critic,
    critiqueSystem,
    `${userPrompt}\n\n## Analysis under review\n${draft.text}\n\n${context}`,
  );
  transcript.push({ step: 2, role: "critique", provider: critic.name, model: critique.model, text: critique.text });

  onProgress(`reconcile: ${arbiter.name} (${arbiter.model})...`);
  const reconciled = await ask(
    arbiter,
    SYSTEM_PROMPT,
    [
      userPrompt,
      "Below are a draft analysis and an adversarial critique of it. Produce the FINAL analysis: accept valid criticisms, reject invalid ones (say why), and present one coherent, well-supported set of guidance.",
      `## Draft\n${draft.text}`,
      `## Critique\n${critique.text}`,
      context,
    ].join("\n\n"),
  );
  transcript.push({ step: 3, role: "reconcile", provider: arbiter.name, model: reconciled.model, text: reconciled.text });

  const saved = saveAnalysis(
    {
      createdAt: new Date().toISOString(),
      mode: "adversarial",
      prompt: userPrompt,
      providers: transcript.map((t) => ({ name: t.provider, model: t.model })),
      includedFiles: files,
      transcript,
      result: reconciled.text,
    },
    root,
  );
  return { ...saved, text: reconciled.text, transcript };
}
