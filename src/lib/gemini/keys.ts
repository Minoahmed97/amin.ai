export type GeminiPurpose = "general" | "vision";

function readNumberedKeys(prefix: "GEMINI_GENERAL" | "GEMINI_VISION"): string[] {
  const pattern = new RegExp("^" + prefix + "_KEY_(\\d+)$");
  return Object.entries(process.env)
    .filter(([name, value]) => pattern.test(name) && Boolean(value?.trim()))
    .sort((a, b) => {
      const left = Number(a[0].match(pattern)?.[1] || 0);
      const right = Number(b[0].match(pattern)?.[1] || 0);
      return left - right;
    })
    .map(([, value]) => value!.trim());
}

export function getGeminiKeys(purpose: GeminiPurpose): string[] {
  const prefix = purpose === "general" ? "GEMINI_GENERAL" : "GEMINI_VISION";
  const combined = (process.env[prefix + "_KEYS"] || "")
    .split(/[\\s,;]+/)
    .map((key) => key.trim())
    .filter(Boolean);
  return [...new Set([...combined, ...readNumberedKeys(prefix)])];
}
