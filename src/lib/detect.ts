import { franc } from "franc-min";

const ISO3_TO_ISO1: Record<string, string> = {
  eng: "en",
  rus: "ru",
  deu: "de",
  fra: "fr",
  spa: "es",
  ita: "it",
  por: "pt",
  nld: "nl",
  pol: "pl",
  jpn: "ja",
  kor: "ko",
  cmn: "zh",
  arb: "ar",
  tur: "tr",
  ukr: "uk",
  ces: "cs",
  swe: "sv",
  dan: "da",
  fin: "fi",
  ell: "el",
  hun: "hu",
  ron: "ro",
  bul: "bg",
  slk: "sk",
  ind: "id",
  zlm: "id",
  tha: "th",
  vie: "vi",
  hin: "hi",
};

const SCRIPT_RULES: [RegExp, string][] = [
  [/[가-힯]/, "ko"],
  [/[぀-ゟ゠-ヿ]/, "ja"],
  [/[一-鿿]/, "zh"],
  [/[؀-ۿ]/, "ar"],
  [/[฀-๿]/, "th"],
  [/[ऀ-ॿ]/, "hi"],
  [/[Ͱ-Ͽ]/, "el"],
  [/[іїєґ]/, "uk"],
  [/[Ѐ-ӿ]/, "ru"],
];

export function detectLanguage(text: string): string | null {
  const sample = text.trim().slice(0, 2000);
  if (!sample) return null;

  try {
    const code = franc(sample, { minLength: 12 });
    const mapped = ISO3_TO_ISO1[code];
    if (mapped) return mapped;
  } catch {
  }

  for (const [re, lang] of SCRIPT_RULES) {
    if (re.test(sample)) return lang;
  }

  return null;
}

export function normalizeLangCode(code: string | null | undefined): string | null {
  if (!code) return null;
  const base = code.toLowerCase().split(/[-_]/)[0];
  return base || null;
}

export function pickFallbackTarget(
  detected: string,
  preferred: string[]
): string {
  for (const lang of preferred) {
    if (lang && lang !== "auto" && lang !== detected) return lang;
  }
  return detected === "en" ? "ru" : "en";
}
