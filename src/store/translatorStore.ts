import { create } from "zustand";

export type ApiProvider = "deepl" | "google" | "bing" | "lara" | "custom";

export interface Language {
  code: string;
  name: string;
}

export const LANGUAGES: Language[] = [
  { code: "auto", name: "Auto-detect" },
  { code: "en", name: "English" },
  { code: "ru", name: "Russian" },
  { code: "de", name: "German" },
  { code: "fr", name: "French" },
  { code: "es", name: "Spanish" },
  { code: "it", name: "Italian" },
  { code: "pt", name: "Portuguese" },
  { code: "nl", name: "Dutch" },
  { code: "pl", name: "Polish" },
  { code: "ja", name: "Japanese" },
  { code: "ko", name: "Korean" },
  { code: "zh", name: "Chinese" },
  { code: "ar", name: "Arabic" },
  { code: "tr", name: "Turkish" },
  { code: "uk", name: "Ukrainian" },
  { code: "cs", name: "Czech" },
  { code: "sv", name: "Swedish" },
  { code: "da", name: "Danish" },
  { code: "fi", name: "Finnish" },
  { code: "el", name: "Greek" },
  { code: "hu", name: "Hungarian" },
  { code: "ro", name: "Romanian" },
  { code: "bg", name: "Bulgarian" },
  { code: "sk", name: "Slovak" },
  { code: "id", name: "Indonesian" },
  { code: "th", name: "Thai" },
  { code: "vi", name: "Vietnamese" },
  { code: "hi", name: "Hindi" },
];

export const API_PROVIDERS: { id: ApiProvider; name: string }[] = [
  { id: "deepl", name: "DeepL" },
  { id: "google", name: "Google Translate" },
  { id: "bing", name: "Microsoft Bing" },
  { id: "lara", name: "Lara Translate" },
  { id: "custom", name: "Custom API URL" },
];

interface TranslatorState {
  sourceText: string;
  translatedText: string;
  sourceLang: string;
  targetLang: string;
  isTranslating: boolean;
  error: string | null;
  detectedLanguage: string | null;
  autoTranslate: boolean;
  activeApi: ApiProvider;
  charCount: number;
  wordCount: number;
  alternatives: string[];
  sourceSelection: { start: number; end: number } | null;
  targetSelection: { start: number; end: number } | null;
  sourceMatch: { start: number; end: number } | null;
  sourceSelectionIsClick: boolean;
  lockedPair: { source: string; sourceLang: string; targetLang: string; api: ApiProvider } | null;

  setSourceText: (text: string) => void;
  setTranslatedText: (text: string) => void;
  setSourceLang: (lang: string) => void;
  setTargetLang: (lang: string) => void;
  setIsTranslating: (loading: boolean) => void;
  setError: (error: string | null) => void;
  setDetectedLanguage: (lang: string | null) => void;
  setAutoTranslate: (auto: boolean) => void;
  setActiveApi: (api: ApiProvider) => void;
  setAlternatives: (alternatives: string[]) => void;
  setSourceSelection: (sel: { start: number; end: number } | null, isClick?: boolean) => void;
  setTargetSelection: (sel: { start: number; end: number } | null) => void;
  setSourceMatch: (r: { start: number; end: number } | null) => void;
  setSyncedTexts: (source: string, translation: string) => void;
  isTranslationLocked: () => boolean;
  swapLanguages: () => void;
  clearAll: () => void;
}

export const useTranslatorStore = create<TranslatorState>((set, get) => ({
  sourceText: "",
  translatedText: "",
  sourceLang: "auto",
  targetLang: "en",
  isTranslating: false,
  error: null,
  detectedLanguage: null,
  autoTranslate: true,
  activeApi: "google",
  charCount: 0,
  wordCount: 0,
  alternatives: [],
  sourceSelection: null,
  targetSelection: null,
  sourceMatch: null,
  sourceSelectionIsClick: false,
  lockedPair: null,

  setSourceText: (text: string) =>
    set({
      sourceText: text,
      sourceSelection: null,
      targetSelection: null,
      charCount: text.length,
      wordCount: text.trim() ? text.trim().split(/\s+/).length : 0,
      error: null,
    }),

  setTranslatedText: (text: string) =>
    set((state) => (state.translatedText === text ? {} : { translatedText: text, targetSelection: null })),
  setSourceLang: (lang: string) => set({ sourceLang: lang }),
  setTargetLang: (lang: string) => set({ targetLang: lang }),
  setIsTranslating: (loading: boolean) => set({ isTranslating: loading }),
  setError: (error: string | null) => set({ error }),
  setDetectedLanguage: (lang: string | null) => set({ detectedLanguage: lang }),
  setAutoTranslate: (auto: boolean) => set({ autoTranslate: auto }),
  setActiveApi: (api: ApiProvider) => set({ activeApi: api }),
  setAlternatives: (alternatives: string[]) => set({ alternatives }),
  setSyncedTexts: (source: string, translation: string) => {
    const state = get();
    set({
      sourceText: source,
      translatedText: translation,
      charCount: source.length,
      wordCount: source.trim() ? source.trim().split(/\s+/).length : 0,
      sourceSelection: null,
      targetSelection: null,
      error: null,
      lockedPair: { source, sourceLang: state.sourceLang, targetLang: state.targetLang, api: state.activeApi },
    });
  },

  isTranslationLocked: () => {
    const { lockedPair, sourceText, sourceLang, targetLang, activeApi } = get();
    return (
      !!lockedPair &&
      lockedPair.source === sourceText &&
      lockedPair.sourceLang === sourceLang &&
      lockedPair.targetLang === targetLang &&
      lockedPair.api === activeApi
    );
  },

  setSourceSelection: (sel, isClick = false) => {
    const { sourceSelection: cur, sourceSelectionIsClick, targetSelection } = get();
    if (cur?.start === sel?.start && cur?.end === sel?.end && sourceSelectionIsClick === isClick) return;
    set({
      sourceSelection: sel,
      sourceSelectionIsClick: !!sel && isClick,
      targetSelection: sel ? null : targetSelection,
    });
  },

  setSourceMatch: (r) => {
    const cur = get().sourceMatch;
    if (cur?.start === r?.start && cur?.end === r?.end) return;
    set({ sourceMatch: r });
  },

  setTargetSelection: (sel) => {
    const { targetSelection: cur, sourceSelection } = get();
    if (cur?.start === sel?.start && cur?.end === sel?.end) return;
    set({
      targetSelection: sel,
      sourceSelection: sel ? null : sourceSelection,
      sourceSelectionIsClick: sel ? false : get().sourceSelectionIsClick,
    });
  },

  swapLanguages: () => {
    const state = get();
    let fromLang = state.sourceLang;
    if (fromLang === "auto") {
      const detected = state.detectedLanguage;
      if (!detected || detected === state.targetLang || !LANGUAGES.some((l) => l.code === detected)) return;
      fromLang = detected;
    }
    set({
      sourceLang: state.targetLang,
      targetLang: fromLang,
      sourceText: state.translatedText,
      translatedText: state.sourceText,
      charCount: state.translatedText.length,
      wordCount: state.translatedText.trim() ? state.translatedText.trim().split(/\s+/).length : 0,
      detectedLanguage: null,
      alternatives: [],
      sourceSelection: null,
      targetSelection: null,
    });
  },

  clearAll: () =>
    set({
      sourceText: "",
      translatedText: "",
      error: null,
      detectedLanguage: null,
      charCount: 0,
      wordCount: 0,
      alternatives: [],
      sourceSelection: null,
      targetSelection: null,
    }),
}));
