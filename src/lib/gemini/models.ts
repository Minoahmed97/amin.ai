import type { GeminiPurpose } from "./keys";

const DEFAULT_MODELS = {
  general: ["gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.5-flash-lite"],
  vision: ["gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.5-flash-lite"],
} satisfies Record<GeminiPurpose, string[]>;

export function getGeminiModels(purpose: GeminiPurpose): string[] {
  const variable = purpose === "general" ? "GEMINI_GENERAL_MODELS" : "GEMINI_VISION_MODELS";
  const configured = (process.env[variable] || "")
    .split(/[\\s,;]+/)
    .map((model) => model.trim())
    .filter(Boolean);
  return configured.length ? [...new Set(configured)] : DEFAULT_MODELS[purpose];
}
