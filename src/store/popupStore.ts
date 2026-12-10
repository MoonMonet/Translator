import { create } from "zustand";
import { useSettingsStore } from "./settingsStore";

type Range = { start: number; end: number };

interface PopupState {
  clipboardText: string;
  translatedText: string;
  sourceLang: string;
  targetLang: string;
  isTranslating: boolean;
  error: string | null;
  showKeyInput: boolean;
  keyInputValue: string;
  keySaveStatus: "idle" | "saving" | "success" | "error";
  detectedLanguage: string | null;
  sourceSelection: Range | null;
  sourceSelectionIsClick: boolean;
  targetSelection: Range | null;
  lockedPair: { source: string; sourceLang: string; targetLang: string; api: string } | null;

  setClipboardText: (text: string) => void;
  setTranslatedText: (text: string) => void;
  setSourceLang: (lang: string) => void;
  setTargetLang: (lang: string) => void;
  setIsTranslating: (loading: boolean) => void;
  setError: (error: string | null) => void;
  setShowKeyInput: (show: boolean) => void;
  setKeyInputValue: (value: string) => void;
  setKeySaveStatus: (status: "idle" | "saving" | "success" | "error") => void;
  setDetectedLanguage: (lang: string | null) => void;
  setSourceSelection: (sel: Range | null, isClick?: boolean) => void;
  setTargetSelection: (sel: Range | null) => void;
  setSyncedTexts: (source: string, translation: string) => void;
  isTranslationLocked: () => boolean;
  reset: () => void;
}

export const usePopupStore = create<PopupState>((set, get) => ({
  clipboardText: "",
  translatedText: "",
  sourceLang: "auto",
  targetLang: "en",
  isTranslating: false,
  error: null,
  showKeyInput: false,
  keyInputValue: "",
  keySaveStatus: "idle",
  detectedLanguage: null,
  sourceSelection: null,
  sourceSelectionIsClick: false,
  targetSelection: null,
  lockedPair: null,

  setClipboardText: (text: string) =>
    set((state) =>
      state.clipboardText === text ? {} : { clipboardText: text, sourceSelection: null, targetSelection: null }
    ),
  setTranslatedText: (text: string) =>
    set((state) => (state.translatedText === text ? {} : { translatedText: text, targetSelection: null })),
  setSourceLang: (lang: string) => set({ sourceLang: lang }),
  setTargetLang: (lang: string) => set({ targetLang: lang }),
  setIsTranslating: (loading: boolean) => set({ isTranslating: loading }),
  setError: (error: string | null) => set({ error }),
  setShowKeyInput: (show: boolean) => set({ showKeyInput: show }),
  setKeyInputValue: (value: string) => set({ keyInputValue: value }),
  setKeySaveStatus: (status) => set({ keySaveStatus: status }),
  setDetectedLanguage: (lang) => set({ detectedLanguage: lang }),
  setSourceSelection: (sel, isClick = false) => {
    const { sourceSelection: cur, sourceSelectionIsClick, targetSelection } = get();
    if (cur?.start === sel?.start && cur?.end === sel?.end && sourceSelectionIsClick === isClick) return;
    set({
      sourceSelection: sel,
      sourceSelectionIsClick: !!sel && isClick,
      targetSelection: sel ? null : targetSelection,
    });
  },
  setTargetSelection: (sel) => {
    const { targetSelection: cur, sourceSelection, sourceSelectionIsClick } = get();
    if (cur?.start === sel?.start && cur?.end === sel?.end) return;
    set({
      targetSelection: sel,
      sourceSelection: sel ? null : sourceSelection,
      sourceSelectionIsClick: sel ? false : sourceSelectionIsClick,
    });
  },
  setSyncedTexts: (source, translation) => {
    const { sourceLang, targetLang } = get();
    set({
      clipboardText: source,
      translatedText: translation,
      sourceSelection: null,
      targetSelection: null,
      error: null,
      lockedPair: { source, sourceLang, targetLang, api: useSettingsStore.getState().activeApi },
    });
  },
  isTranslationLocked: () => {
    const { lockedPair, clipboardText, sourceLang, targetLang } = get();
    return (
      !!lockedPair &&
      lockedPair.source === clipboardText &&
      lockedPair.sourceLang === sourceLang &&
      lockedPair.targetLang === targetLang &&
      lockedPair.api === useSettingsStore.getState().activeApi
    );
  },
  reset: () =>
    set({
      clipboardText: "",
      translatedText: "",
      error: null,
      showKeyInput: false,
      keyInputValue: "",
      keySaveStatus: "idle",
      detectedLanguage: null,
      sourceSelection: null,
      sourceSelectionIsClick: false,
      targetSelection: null,
      lockedPair: null,
    }),
}));
