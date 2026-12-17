import { GoogleGenAI } from "@google/genai";
import { getGeminiKeys, type GeminiPurpose } from "./keys";
import { getGeminiModels } from "./models";

export type InlineImage = {
  data: string;
  mime_type: "image/jpeg" | "image/png" | "image/webp" | "image/gif";
};

export type GeminiRequest = {
  purpose: GeminiPurpose;
  prompt: string;
  images?: InlineImage[];
};

export type GeminiResult = { text: string; model: string; keyIndex: number };

function statusOf(error: unknown): number | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  const value = error as { status?: unknown; code?: unknown; statusCode?: unknown };
  const candidate = Number(value.status ?? value.statusCode ?? value.code);
  return Number.isFinite(candidate) ? candidate : undefined;
}

function isRetryable(error: unknown): boolean {
  const status = statusOf(error);
  const message = error instanceof Error ? error.message.toUpperCase() : "";
  return status === 408 || status === 401 || status === 403 ||
    status === 429 || (status !== undefined && status >= 500) ||
    /RESOURCE_EXHAUSTED|QUOTA|UNAVAILABLE|RATE.?LIMIT|TIMEOUT|ECONNRESET|ETIMEDOUT/.test(message);
}

export async function runGemini(request: GeminiRequest): Promise<GeminiResult> {
  const keys = getGeminiKeys(request.purpose);
  const models = getGeminiModels(request.purpose);
  if (keys.length === 0) {
    throw new Error(request.purpose === "general" ? "GEMINI_GENERAL_KEYS_MISSING" : "GEMINI_VISION_KEYS_MISSING");
  }

  let lastError: unknown;
  for (let keyIndex = 0; keyIndex < keys.length; keyIndex += 1) {
    const client = new GoogleGenAI({ apiKey: keys[keyIndex] });
    for (const model of models) {
      try {
        const input = request.images?.length
          ? [
              { type: "text" as const, text: request.prompt },
              ...request.images.map((image) => ({
                type: "image" as const, data: image.data, mime_type: image.mime_type,
              })),
            ]
          : request.prompt;

        // Case material is not retained as a reusable Interactions record by Google.
        const interaction = await client.interactions.create({ model, input, store: false });
        const text = interaction.output_text?.trim();
        if (!text) throw new Error("GEMINI_EMPTY_OUTPUT");
        return { text, model, keyIndex: keyIndex + 1 };
      } catch (error) {
        lastError = error;
        if (!isRetryable(error)) throw error;
      }
    }
  }

  const failure = new Error("GEMINI_ALL_ROUTES_EXHAUSTED");
  (failure as Error & { status?: number }).status = statusOf(lastError);
  throw failure;
}
