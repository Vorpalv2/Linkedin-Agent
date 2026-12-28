#!/usr/bin/env node

import { createInterface } from "node:readline/promises";
import { mkdir, readFile, stat, unlink, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { argv, stdin, stdout } from "node:process";
import { Client } from "eve/client";

const defaultAgentUrl = "https://linkedin-agent-ivory.vercel.app";
const agentUrl = process.env.LINKEDIN_AGENT_URL ?? defaultAgentUrl;
const DEFAULT_MODEL = "mistral/mistral-5-nano";
const MODEL_ID_PATTERN = /^[a-z0-9-]+\/[a-z0-9._-]+$/i;

// Curated Vercel AI Gateway tool-use capable models.
// `free: true` = $0/token on Vercel AI Gateway (no credits consumed).
// `free: false` = metered per token (uses Vercel's $5/mo Free-tier credits or paid credits).
const VERCEL_MODELS = [
  // Zero-cost models ($0 / no credits needed)
  {
    id: "nvidia/nemotron-3.5-lightning-free",
    label: "Nemotron 3.5 Lightning Free",
    free: true,
    pricing: "$0 / $0 per 1M",
  },
  {
    id: "recursive/flint-v1.1",
    label: "Flint v1.1",
    free: true,
    pricing: "$0 / $0 per 1M",
  },
  {
    id: "reflection/beam-contributor",
    label: "Beam 1.0 Contributor",
    free: true,
    pricing: "$0 / $0 per 1M",
  },
  // Low-cost & flagship models (uses Vercel AI Gateway credits / $5/mo free tier)
  {
    id: "mistral/mistral-5-nano",
    label: "Mistral 5 Nano (default)",
    free: false,
    pricing: "$0.10 / $0.30 per 1M",
  },
  {
    id: "openai/gpt-5-nano",
    label: "GPT-5 Nano",
    free: false,
    pricing: "$0.05 / $0.40 per 1M",
  },
  {
    id: "google/gemini-2.5-flash-lite",
    label: "Gemini 2.5 Flash Lite",
    free: false,
    pricing: "$0.10 / $0.40 per 1M",
  },
  {
    id: "mistral/mistral-5-flash",
    label: "Mistral 5 Flash",
    free: false,
    pricing: "$0.21 / $0.60 per 1M",
  },
  {
    id: "openai/gpt-5-mini",
    label: "GPT-5 Mini",
    free: false,
    pricing: "$0.25 / $2.00 per 1M",
  },
  {
    id: "google/gemini-2.5-flash",
    label: "Gemini 2.5 Flash",
    free: false,
    pricing: "$0.30 / $2.50 per 1M",
  },
  {
    id: "google/gemini-3-flash",
    label: "Gemini 3 Flash",
    free: false,
    pricing: "$0.50 / $3.00 per 1M",
  },
  {
    id: "deepseek/deepseek-v3.2",
    label: "DeepSeek V3.2",
    free: false,
    pricing: "$0.62 / $1.85 per 1M",
  },
  {
    id: "anthropic/claude-haiku-4.5",
    label: "Claude Haiku 4.5",
    free: false,
    pricing: "$1.00 / $5.00 per 1M",
  },
  {
    id: "google/gemini-2.5-pro",
    label: "Gemini 2.5 Pro",
    free: false,
    pricing: "$1.25 / $10.00 per 1M",
  },
  {
    id: "anthropic/claude-sonnet-4.6",
    label: "Claude Sonnet 4.6",
    free: false,
    pricing: "$3.00 / $15.00 per 1M",
  },
  {
    id: "anthropic/claude-opus-4.5",
    label: "Claude Opus 4.5",
    free: false,
    pricing: "$5.00 / $25.00 per 1M",
  },
];

function getConfigPath() {
  if (process.platform === "win32" && process.env.APPDATA) {
    return path.join(process.env.APPDATA, "linkedin-repo-storyteller", "config.json");
  }
  const xdgConfigHome = process.env.XDG_CONFIG_HOME || path.join(homedir(), ".config");
  return path.join(xdgConfigHome, "linkedin-repo-storyteller", "config.json");
}

async function loadConfig() {
  try {
    const raw = await readFile(getConfigPath(), "utf8");
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

async function saveConfig(patch) {
  const configPath = getConfigPath();
  const current = await loadConfig();
  const next = { ...current, ...patch };
  await mkdir(path.dirname(configPath), { recursive: true, mode: 0o700 });
  await writeFile(configPath, `${JSON.stringify(next, null, 2)}\n`, {
    encoding: "utf8",
    mode: 0o600,
  });
  return configPath;
}

async function clearSavedConfig() {
  try {
    await unlink(getConfigPath());
    return true;
  } catch (error) {
    if (error?.code === "ENOENT") return false;
    throw error;
  }
}

function printWelcome() {
  console.log(`\n\x1b[36m╭──────────────────────────────────────────────────────╮\x1b[0m`);
  console.log(`\x1b[36m│\x1b[0m              \x1b[1mLINKEDIN REPO STORYTELLER\x1b[0m              \x1b[36m│\x1b[0m`);
  console.log(`\x1b[36m│\x1b[0m  Turn the engineering behind a repo into a post.   \x1b[36m│\x1b[0m`);
  console.log(`\x1b[36m╰──────────────────────────────────────────────────────╯\x1b[0m\n`);
  console.log("I’ll explore the project and draft a LinkedIn post for you.");
  console.log("Paste a public GitHub repository URL, optionally with a /tree/branch path.\n");
}

function formatModelTag(model) {
  if (model.free) {
    return `\x1b[32m[NO CREDITS · FREE $0]\x1b[0m`;
  }
  return `\x1b[33m[USES CREDITS · ${model.pricing}]\x1b[0m`;
}

async function askForModel({ cliModelFlag, forcePicker = false } = {}) {
  if (cliModelFlag) {
    if (!MODEL_ID_PATTERN.test(cliModelFlag)) {
      throw new Error(`Invalid model ID "${cliModelFlag}". Expected format: provider/model-name`);
    }
    try {
      await saveConfig({ model: cliModelFlag });
    } catch {
      // Non-fatal
    }
    console.log(`\x1b[2mModel: ${cliModelFlag}\x1b[0m\n`);
    return cliModelFlag;
  }

  const config = await loadConfig();
  const savedModel =
    typeof config.model === "string" && MODEL_ID_PATTERN.test(config.model)
      ? config.model
      : null;

  if (!forcePicker && savedModel) {
    const known = VERCEL_MODELS.find((m) => m.id === savedModel);
    const badge = known ? ` ${formatModelTag(known)}` : "";
    console.log(
      `\x1b[2mUsing saved model: ${savedModel}\x1b[0m${badge} \x1b[2m(pass --model to change)\x1b[0m\n`,
    );
    return savedModel;
  }

  console.log("\x1b[1mChoose a Vercel AI Gateway model:\x1b[0m");
  console.log(
    "\x1b[2m(Vercel Free tier includes $5/mo credits for metered models; FREE models use $0 credits.)\x1b[0m\n",
  );

  VERCEL_MODELS.forEach((model, index) => {
    const num = String(index + 1).padStart(2, " ");
    const isCurrent = (savedModel ?? DEFAULT_MODEL) === model.id;
    const marker = isCurrent ? "\x1b[36m*\x1b[0m" : " ";
    console.log(
      ` ${marker} ${num}. ${model.label.padEnd(28)} ${formatModelTag(model)}  \x1b[2m(${model.id})\x1b[0m`,
    );
  });
  console.log(
    `\n\x1b[2mEnter a number (1-${VERCEL_MODELS.length}), type any Vercel Gateway ID (provider/model), or press Enter for ${savedModel ?? DEFAULT_MODEL}:\x1b[0m`,
  );

  const terminal = createInterface({ input: stdin, output: stdout });
  try {
    while (true) {
      const answer = (await terminal.question("\x1b[36m›\x1b[0m Model: ")).trim();
      let chosen = null;

      if (!answer) {
        chosen = savedModel ?? DEFAULT_MODEL;
      } else if (/^\d+$/.test(answer)) {
        const idx = Number.parseInt(answer, 10) - 1;
        if (idx >= 0 && idx < VERCEL_MODELS.length) {
          chosen = VERCEL_MODELS[idx].id;
        }
      } else if (MODEL_ID_PATTERN.test(answer)) {
        chosen = answer;
      }

      if (chosen) {
        try {
          await saveConfig({ model: chosen });
        } catch {
          // Non-fatal
        }
        console.log(`\x1b[2mSelected model: ${chosen} (saved; pass --model to change).\x1b[0m\n`);
        return chosen;
      }

      console.log(`Please enter 1-${VERCEL_MODELS.length}, a provider/model ID, or press Enter.\n`);
    }
  } finally {
    terminal.close();
  }
}

function normalizeGitHubUrl(value) {
  let url;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }

  if (
    url.protocol !== "https:" ||
    url.hostname !== "github.com" ||
    url.port ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) return null;

  let parts;
  try {
    parts = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
  } catch {
    return null;
  }

  if (parts.some((part) => part === "." || part === "..")) return null;

  const [owner, rawRepository, route, ...branchParts] = parts;
  if (!owner || !rawRepository || owner.includes("/") || rawRepository.includes("/") || !/^[\w-]+$/.test(owner)) return null;

  const repository = rawRepository.replace(/\.git$/i, "");
  if (!repository || repository === "." || repository === ".." || !/^[\w.-]+$/.test(repository)) return null;

  let branch = null;
  if (parts.length === 2) {
    // Repository root: analyze the default branch.
  } else if (route === "tree" && branchParts.length > 0) {
    branch = branchParts.join("/");
    if (
      branch.startsWith("/") ||
      branch.endsWith("/") ||
      branch === "@" ||
      branch.includes("//") ||
      branch.includes("..") ||
      branch.includes("@{") ||
      /[\x00-\x20\x7f~^:?*\\[]/.test(branch) ||
      branch.split("/").some((part) => part.startsWith(".") || part.endsWith(".") || /\.lock$/i.test(part))
    ) return null;
  } else {
    return null;
  }

  const encodedRepository = encodeURIComponent(repository);
  if (!branch) return `https://github.com/${owner}/${encodedRepository}`;

  const encodedBranch = branch.split("/").map(encodeURIComponent).join("/");
  return `https://github.com/${owner}/${encodedRepository}/tree/${encodedBranch}`;
}

async function askForRepository() {
  const terminal = createInterface({ input: stdin, output: stdout });
  try {
    while (true) {
      const answer = await terminal.question("\x1b[36m›\x1b[0m GitHub repo URL: ");
      const repoUrl = normalizeGitHubUrl(answer);
      if (repoUrl) return repoUrl;
      console.log("Enter a URL like https://github.com/owner/repo or https://github.com/owner/repo/tree/branch-name.\n");
    }
  } finally {
    terminal.close();
  }
}

async function askForGatewayKey({ resetKey = false } = {}) {
  const envKey = process.env.EVE_GATEWAY_KEY ?? process.env.AI_GATEWAY_API_KEY;
  if (!resetKey && envKey?.trim()) return envKey.trim();

  if (resetKey) {
    const config = await loadConfig();
    delete config.gatewayApiKey;
    try {
      await saveConfig(config);
    } catch {
      // Ignore
    }
  } else {
    const config = await loadConfig();
    if (typeof config.gatewayApiKey === "string" && config.gatewayApiKey.trim()) {
      console.log("\x1b[2mUsing saved Vercel AI Gateway API key (pass --reset-key to change).\x1b[0m");
      return config.gatewayApiKey.trim();
    }
  }

  try {
    const parsed = new URL(agentUrl);
    if (!resetKey && (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1")) {
      return null;
    }
  } catch {
    // Fall through to prompt
  }

  if (!stdin.isTTY || typeof stdin.setRawMode !== "function") {
    throw new Error("The Gateway API key prompt requires an interactive terminal so the key can stay hidden.");
  }

  stdout.write("\x1b[1mVercel AI Gateway API key\x1b[0m (input hidden): ");
  stdin.setRawMode(true);
  stdin.resume();
  let value = "";

  try {
    const apiKey = await new Promise((resolve, reject) => {
      const onData = (chunk) => {
        for (const character of chunk.toString("utf8")) {
          if (character === "\u0003" || character === "\u001b") {
            cleanup();
            reject(new Error("Gateway API key entry cancelled."));
            return;
          }
          if (character === "\r" || character === "\n") {
            const enteredKey = value.trim();
            cleanup();
            if (!enteredKey) {
              reject(new Error("A Vercel AI Gateway API key is required to run an analysis."));
            } else {
              resolve(enteredKey);
            }
            return;
          }
          if (character === "\u007f" || character === "\b") {
            if (value.length) {
              value = value.slice(0, -1);
              stdout.write("\b \b");
            }
            continue;
          }
          if (character >= " ") {
            value += character;
            stdout.write("•");
          }
        }
      };

      function cleanup() {
        stdin.off("data", onData);
        stdin.setRawMode(false);
        stdout.write("\n");
      }

      stdin.on("data", onData);
    });

    try {
      const savedPath = await saveConfig({ gatewayApiKey: apiKey });
      console.log(`\x1b[2mSaved API key to ${savedPath} (pass --reset-key to change).\x1b[0m`);
    } catch {
      console.log("\x1b[2mCould not persist API key locally; continuing for this run.\x1b[0m");
    }

    return apiKey;
  } finally {
    if (stdin.isRaw) stdin.setRawMode(false);
  }
}

function describeError(error) {
  if (error?.status) {
    return `The Eve server returned HTTP ${error.status}${error.body ? `: ${error.body}` : "."}`;
  }
  return error instanceof Error ? error.message : String(error);
}

async function getDesktopPath() {
  const desktopPaths = [];
  if (process.platform === "win32") {
    for (const oneDrivePath of [process.env.OneDrive, process.env.OneDriveConsumer, process.env.OneDriveCommercial]) {
      if (oneDrivePath) desktopPaths.push(path.join(oneDrivePath, "Desktop"));
    }
  }
  desktopPaths.push(path.join(homedir(), "Desktop"));

  for (const desktopPath of desktopPaths) {
    try {
      if ((await stat(desktopPath)).isDirectory()) return desktopPath;
    } catch {
      // Try the next conventional Desktop location.
    }
  }

  const defaultDesktop = path.join(homedir(), "Desktop");
  try {
    await mkdir(defaultDesktop, { recursive: true });
    return defaultDesktop;
  } catch {
    throw new Error("Could not access a Desktop folder to save the LinkedIn draft.");
  }
}

async function saveDraftToDesktop(text) {
  const desktopPath = await getDesktopPath();
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const filePath = path.join(desktopPath, `linkedin-post-${timestamp}.md`);
  await writeFile(filePath, `${text.trim()}\n`, { encoding: "utf8", flag: "wx" });
  return filePath;
}

function parseCliArgs(rawArgs) {
  let logout = false;
  let resetKey = false;
  let forceModelPicker = false;
  let cliModelFlag = null;

  for (let i = 0; i < rawArgs.length; i += 1) {
    const arg = rawArgs[i];
    if (arg === "--logout") logout = true;
    else if (arg === "--reset-key") resetKey = true;
    else if (arg === "--model") {
      const next = rawArgs[i + 1];
      if (next && !next.startsWith("-")) {
        cliModelFlag = next;
        i += 1;
      } else {
        forceModelPicker = true;
      }
    } else if (arg.startsWith("--model=")) {
      cliModelFlag = arg.slice("--model=".length).trim();
    }
  }

  return { logout, resetKey, forceModelPicker, cliModelFlag };
}

async function main() {
  const { logout, resetKey, forceModelPicker, cliModelFlag } = parseCliArgs(argv.slice(2));
  if (logout) {
    const removed = await clearSavedConfig();
    console.log(removed ? "Removed saved config (API key & model preference)." : "No saved config found.");
    return;
  }

  printWelcome();
  const gatewayApiKey = await askForGatewayKey({ resetKey });
  const selectedModel = await askForModel({ cliModelFlag, forcePicker: forceModelPicker });
  const repoUrl = await askForRepository();

  console.log(`\n\x1b[2mConnecting to ${agentUrl} (model: ${selectedModel})…\x1b[0m`);
  console.log("\x1b[33m⠋\x1b[0m Starting repository analysis…\n");

  const client = new Client({
    host: agentUrl,
    headers: () => (gatewayApiKey ? { "x-eve-gateway-key": gatewayApiKey } : {}),
    redirect: "error",
  });
  const { response } = await client.sessions.create({
    message: `Analyze this GitHub repository and draft a LinkedIn post: ${repoUrl}`,
    clientContext: { model: selectedModel },
  });

  let wroteAssistantText = false;
  let assistantText = "";
  let draftToSave = "";
  for await (const event of response) {
    if (event.type === "message.appended") {
      assistantText += event.data.messageDelta;
      if (!wroteAssistantText) {
        stdout.write("\n");
        wroteAssistantText = true;
      }
      stdout.write(event.data.messageDelta);
    } else if (event.type === "action.result") {
      const result = event.data.result;
      if (result.kind === "tool-result" && result.output && typeof result.output === "object") {
        const contentToSave = result.output.contentToSave;
        if (typeof contentToSave === "string") draftToSave = contentToSave;
      }
    } else if (event.type === "actions.requested") {
      const actions = event.data.actions ?? [];
      const labels = actions.map((action) => action.label ?? action.name).filter(Boolean);
      if (labels.length) console.log(`\n\x1b[2mWorking: ${labels.join(", ")}…\x1b[0m`);
    } else if (event.type === "session.failed") {
      const details = event.data?.details;
      if (details?.statusCode === 401 || details?.gatewayType === "authentication_error") {
        throw new Error(
          "AI Gateway authentication failed. Run again with --reset-key to enter a new API key.",
        );
      }
      throw new Error(
        event.data?.message || "The agent session failed. Check the deployment logs and try again.",
      );
    }
  }

  if (wroteAssistantText) stdout.write("\n");
  const draft = draftToSave || assistantText.trim();
  if (draft) {
    const savedPath = await saveDraftToDesktop(draft);
    console.log(`\n\x1b[32m✓ Analysis finished. Draft saved to ${savedPath}\x1b[0m`);
  } else {
    console.log("\n\x1b[32m✓ Analysis finished.\x1b[0m");
    console.log("No draft text was returned to save.");
  }
}

main().catch((error) => {
  console.error(`\n\x1b[31mCould not complete the analysis:\x1b[0m ${describeError(error)}`);
  process.exitCode = 1;
});
