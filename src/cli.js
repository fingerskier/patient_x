import { parseArgs } from "node:util";
import { buildCatalog, loadCatalog } from "./catalog.js";
import { createAnonymizer, persistMap, saveIdentityNames } from "./anonymize.js";
import { PROVIDERS, getProvider, resolveProviders } from "./providers/index.js";
import { runAnalysis } from "./analyze.js";
import { runAdversarial, runRoundRobin } from "./collaborate.js";
import { getAnalysis, listAnalyses } from "./store.js";

const HELP = `patient-x — examine one person's medical & fitness data and get AI guidance

Usage:
  patient-x catalog <data-dir>            Scan a directory, parse files, write metadata catalog
  patient-x anonymize [--text <s>|--file <f>]  Preview PII redaction (nothing is sent anywhere)
  patient-x identity add <name...>        Register names to redact before inference
  patient-x providers                     Show which AI providers have credentials configured
  patient-x analyze [options]             Anonymize catalog (+files) and get one AI analysis
  patient-x collab [options]              Multi-AI collaboration (round-robin or adversarial)
  patient-x analyses [list|show <id>]     Browse stored analyses

Analyze / collab options:
  -p, --provider <name>     Provider to use (repeatable for collab): anthropic | openai | gemini
  -m, --mode <mode>         collab only: round-robin (default) | adversarial
  -q, --prompt <text>       Question to ask about the data
  -f, --file <path>         Include a data file's (anonymized) contents (repeatable)

Credentials (checked in order):
  anthropic  ANTHROPIC_API_KEY / ANTHROPIC_AUTH_TOKEN / ant-CLI or Claude Code local OAuth
  openai     OPENAI_API_KEY
  gemini     GEMINI_API_KEY or GOOGLE_API_KEY

All data stays local except the anonymized context sent to the provider(s) you choose.
State lives in ./.patient_x/ (catalog, redaction map, stored analyses) — do not commit it.
`;

function parse(argv, extra = {}) {
  return parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      provider: { type: "string", short: "p", multiple: true },
      mode: { type: "string", short: "m" },
      prompt: { type: "string", short: "q" },
      file: { type: "string", short: "f", multiple: true },
      text: { type: "string" },
      help: { type: "boolean", short: "h" },
      ...extra,
    },
  });
}

export async function main(argv) {
  const [command, ...rest] = argv;

  if (!command || command === "help" || command === "--help" || command === "-h") {
    console.log(HELP);
    return;
  }

  switch (command) {
    case "catalog": {
      const { positionals } = parse(rest);
      const dir = positionals[0];
      if (!dir) throw new Error("usage: patient-x catalog <data-dir>");
      const catalog = buildCatalog(dir);
      console.log(`cataloged ${catalog.fileCount} file(s) from ${catalog.dataDir} -> .patient_x/catalog.json`);
      for (const f of catalog.files) {
        console.log(`  ${f.path}  [${f.type}]  ${f.summary.kind ?? ""}`);
      }
      if (catalog.errors.length) {
        console.log(`errors:`);
        for (const e of catalog.errors) console.log(`  ${e.path}: ${e.error}`);
      }
      return;
    }

    case "identity": {
      const { positionals } = parse(rest);
      if (positionals[0] !== "add" || positionals.length < 2) {
        throw new Error('usage: patient-x identity add "<name>" [more names...]');
      }
      const identity = saveIdentityNames(positionals.slice(1));
      console.log(`redaction name list: ${identity.names.join(", ")}`);
      return;
    }

    case "anonymize": {
      const { values } = parse(rest);
      const anonymizer = createAnonymizer();
      let input;
      if (values.text) {
        input = values.text;
      } else if (values.file?.length) {
        const fs = await import("node:fs");
        input = fs.readFileSync(values.file[0], "utf8");
      } else {
        // preview redaction of the catalog itself
        const catalog = loadCatalog();
        input = JSON.stringify(catalog, null, 2);
      }
      console.log(anonymizer.redact(input));
      persistMap(anonymizer);
      return;
    }

    case "providers": {
      for (const provider of Object.values(PROVIDERS)) {
        const { ok, source } = provider.available();
        const status = ok ? `ready (${source})` : "not configured";
        console.log(`  ${provider.name.padEnd(10)} ${provider.model.padEnd(24)} ${status}`);
      }
      return;
    }

    case "analyze": {
      const { values } = parse(rest);
      const provider = values.provider?.length ? getProvider(values.provider[0]) : resolveProviders()[0];
      const check = provider.available();
      if (!check.ok) throw new Error(`provider "${provider.name}" has no credentials configured`);
      const { id, text } = await runAnalysis({
        provider,
        prompt: values.prompt,
        files: values.file || [],
        onProgress: (msg) => console.error(msg),
      });
      console.log(text);
      console.error(`\nsaved as analysis ${id}`);
      return;
    }

    case "collab": {
      const { values } = parse(rest);
      const providers = resolveProviders(values.provider);
      if (providers.length < 2) {
        throw new Error(
          "collaboration needs at least 2 providers — pass -p twice (e.g. -p anthropic -p openai) or configure more credentials",
        );
      }
      for (const p of providers) {
        if (!p.available().ok) throw new Error(`provider "${p.name}" has no credentials configured`);
      }
      const mode = values.mode || "round-robin";
      const run = mode === "adversarial" ? runAdversarial : mode === "round-robin" ? runRoundRobin : null;
      if (!run) throw new Error(`unknown collab mode "${mode}" (round-robin | adversarial)`);
      const { id, text } = await run({
        providers,
        prompt: values.prompt,
        files: values.file || [],
        onProgress: (msg) => console.error(msg),
      });
      console.log(text);
      console.error(`\nsaved as analysis ${id}`);
      return;
    }

    case "analyses": {
      const { positionals } = parse(rest);
      const [sub = "list", id] = positionals;
      if (sub === "list") {
        const all = listAnalyses();
        if (all.length === 0) {
          console.log("no stored analyses yet");
          return;
        }
        for (const a of all) {
          const who = (a.providers || []).map((p) => p.name).join("+");
          console.log(`  ${a.id}  [${a.mode}]  ${who}  ${a.prompt?.slice(0, 60) ?? ""}`);
        }
      } else if (sub === "show") {
        if (!id) throw new Error("usage: patient-x analyses show <id>");
        const record = getAnalysis(id);
        if (record.transcript) {
          for (const step of record.transcript) {
            console.log(`\n===== step ${step.step} (${step.role}: ${step.provider}/${step.model}) =====\n`);
            console.log(step.text);
          }
          console.log(`\n===== final =====\n`);
        }
        console.log(record.result);
      } else {
        throw new Error(`unknown analyses subcommand "${sub}" (list | show)`);
      }
      return;
    }

    default:
      throw new Error(`unknown command "${command}" — run "patient-x help"`);
  }
}
