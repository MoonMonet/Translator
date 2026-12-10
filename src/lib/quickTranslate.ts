import { isGoogleLimited, isRateLimitError, markGoogleLimited } from "@/lib/translate";

export interface QuickResult {
  text: string;
  candidates: string[];
}

const cache = new Map<string, QuickResult>();

export async function quickTranslate(text: string, from: string, to: string): Promise<QuickResult> {
  const key = `${from || "auto"}|${to}|${text}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const { invoke } = await import("@tauri-apps/api/core");
  const call = (api: "google" | "bing") =>
    invoke<{ translated_text: string; alternatives: string[] }>("translate_text", {
      request: { text, from: from || "auto", to, api, api_key: "", use_free_api: true },
    });

  let result: { translated_text: string; alternatives: string[] };
  if (isGoogleLimited()) {
    result = await call("bing");
  } else {
    try {
      result = await call("google");
    } catch (e) {
      if (!isRateLimitError(e)) throw e;
      markGoogleLimited();
      result = await call("bing");
    }
  }

  const out: QuickResult = {
    text: result.translated_text,
    candidates: [result.translated_text, ...(result.alternatives || [])].filter((c) => c && c.trim()),
  };
  if (cache.size > 500) cache.clear();
  cache.set(key, out);
  return out;
}

export function getCachedQuick(text: string, from: string, to: string): QuickResult | undefined {
  return cache.get(`${from || "auto"}|${to}|${text}`);
}
