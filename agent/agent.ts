import { defineAgent, defineDynamic } from "eve";

const DEFAULT_MODEL = "google/gemini-2.5-flash";
const FALLBACK_MODELS = [
  "openai/gpt-5-mini",
  "anthropic/claude-haiku-4.5",
  "mistral/mistral-5-nano",
];
const MODEL_ID_PATTERN = /^[a-z0-9-]+\/[a-z0-9._-]+$/i;

function extractRequestedModel(messages: readonly unknown[]): string | null {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const message = messages[i] as { role?: string; content?: unknown } | null;
    if (!message || message.role !== "user") continue;

    const texts: string[] = [];
    if (typeof message.content === "string") {
      texts.push(message.content);
    } else if (Array.isArray(message.content)) {
      for (const part of message.content) {
        if (
          part &&
          typeof part === "object" &&
          "text" in part &&
          typeof (part as { text?: unknown }).text === "string"
        ) {
          texts.push((part as { text: string }).text);
        }
      }
    }

    for (const text of texts) {
      const trimmed = text.trim();
      if (trimmed.startsWith("{")) {
        try {
          const parsed = JSON.parse(trimmed) as { model?: unknown };
          if (
            typeof parsed.model === "string" &&
            MODEL_ID_PATTERN.test(parsed.model.trim())
          ) {
            return parsed.model.trim();
          }
        } catch {
          // Fall through to regex extraction
        }
      }

      const match = trimmed.match(
        /"model"\s*:\s*"([a-z0-9-]+\/[a-z0-9._-]+)"/i,
      );
      if (match?.[1] && MODEL_ID_PATTERN.test(match[1])) {
        return match[1];
      }
    }
  }
  return null;
}

export default defineAgent({
  model: defineDynamic({
    events: {
      "turn.started": (_event, ctx) => {
        const primary = extractRequestedModel(ctx.messages) ?? DEFAULT_MODEL;
        const fallbacks = FALLBACK_MODELS.filter((m) => m !== primary);
        return {
          model: primary,
          modelOptions: {
            providerOptions: {
              gateway: {
                models: fallbacks,
              },
            },
          },
        };
      },
    },
  }),
});
