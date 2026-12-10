export interface SynonymGroup {
  pos: string;
  terms: string[];
}

export interface ThesaurusResult {
  status: "ok" | "not_found" | "not_installed" | "unsupported";
  lemma: string | null;
  groups: SynonymGroup[];
  size_mb: number | null;
}

const cache = new Map<string, ThesaurusResult>();
const downloads = new Map<string, Promise<void>>();

export async function lookupSynonyms(word: string, lang: string): Promise<ThesaurusResult> {
  const key = `${lang}|${word.toLowerCase()}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const { invoke } = await import("@tauri-apps/api/core");
  const result = await invoke<ThesaurusResult>("thesaurus_lookup", { word, lang });
  if (result.status !== "not_installed") {
    if (cache.size > 1000) cache.clear();
    cache.set(key, result);
  }
  return result;
}

export function downloadThesaurus(lang: string): Promise<void> {
  const running = downloads.get(lang);
  if (running) return running;

  const p = (async () => {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("thesaurus_download", { lang });
    for (const k of Array.from(cache.keys())) {
      if (k.startsWith(`${lang}|`)) cache.delete(k);
    }
  })().finally(() => downloads.delete(lang));

  downloads.set(lang, p);
  return p;
}
