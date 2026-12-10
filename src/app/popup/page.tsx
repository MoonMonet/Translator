"use client";

import { useEffect, useCallback, useState, useRef } from "react";
import { usePopupStore } from "@/store/popupStore";
import { useSettingsStore } from "@/store/settingsStore";
import { API_PROVIDERS, useTranslatorStore } from "@/store/translatorStore";
import type { ApiProvider } from "@/store/translatorStore";
import { translateText, validateApiKey, isFreeProvider } from "@/lib/translate";
import { detectLanguage, pickFallbackTarget } from "@/lib/detect";
import { loadCache } from "@/lib/settingsCache";
import LanguageSelector from "@/components/LanguageSelector";
import InteractiveTranslatedText from "@/components/InteractiveTranslatedText";
import SyncStatus from "@/components/SyncStatus";
import HighlightedText from "@/components/HighlightedText";
import ResizeHandles from "@/components/ResizeHandles";
import { wordAt } from "@/lib/align";
import { fixKeyboardLayout, switchSystemLayout as switchOsLayout } from "@/lib/layout";
import { useAlignedHighlight, getElementSelection } from "@/hooks/useAlignedHighlight";
import { useEditSync } from "@/hooks/useEditSync";
import DropdownPortal from "@/components/DropdownPortal";
import {
  X,
  GripHorizontal,
  Copy,
  Check,
  Key,
  Loader2,
  ArrowRight,
  ChevronUp,
  TriangleAlert,
  ArrowRightLeft,
  Pencil,
  Pin,
  PinOff,
  SquareArrowOutUpRight,
} from "lucide-react";
import Image from "next/image";

export default function PopupPage() {
  const {
    clipboardText,
    translatedText,
    sourceLang,
    targetLang,
    isTranslating,
    error,
    showKeyInput,
    keyInputValue,
    keySaveStatus,
    detectedLanguage,
    sourceSelection,
    sourceSelectionIsClick,
    targetSelection,
    setSourceSelection,
    setTargetSelection,
    setDetectedLanguage,
    setClipboardText,
    setTranslatedText,
    setSourceLang,
    setTargetLang,
    setIsTranslating,
    setError,
    setShowKeyInput,
    setKeyInputValue,
    setKeySaveStatus,
    reset,
  } = usePopupStore();

  const { activeApi, setActiveApi, loadFromStore, setApiKey, saveToStore, providerModes } =
    useSettingsStore();

  const [copied, setCopied] = useState(false);
  const [isTranslatorSelectOpen, setIsTranslatorSelectOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editText, setEditText] = useState("");
  const [isSwapping, setIsSwapping] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [isPinned, setIsPinned] = useState(true);
  const [isEditingInput, setIsEditingInput] = useState(false);
  const [replaceError, setReplaceError] = useState<string | null>(null);
  const [layoutFix, setLayoutFix] = useState<{ original: string; from: string; to: string } | null>(null);
  const initRef = useRef(false);
  const translatorSelectRef = useRef<HTMLDivElement>(null);
  const editTextareaRef = useRef<HTMLTextAreaElement>(null);
  const inputTextareaRef = useRef<HTMLTextAreaElement>(null);
  const translatorBtnRef = useRef<HTMLButtonElement>(null);
  const translatorPortalRef = useRef<HTMLDivElement>(null);
  const retranslateTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestIdRef = useRef(0);

  const isFreeMode = isFreeProvider(activeApi, providerModes[activeApi]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      const target = event.target as Node;
      const insideToggle = translatorSelectRef.current?.contains(target);
      const insidePortal = translatorPortalRef.current?.contains(target);
      if (!insideToggle && !insidePortal) {
        setIsTranslatorSelectOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const readClipboard = useCallback(async () => {
    try {
      const { readText } = await import(
        "@tauri-apps/plugin-clipboard-manager"
      );
      const raw = await readText();
      if (raw) {
        const layoutSettings = useSettingsStore.getState();
        const fix = layoutSettings.autoFixLayout ? fixKeyboardLayout(raw) : null;
        const text = fix ? fix.text : raw;
        if (fix && layoutSettings.switchSystemLayout) switchOsLayout(fix.to);
        setLayoutFix(fix ? { original: raw, from: fix.changes[0].from, to: fix.changes[0].to } : null);
        let savedSource: string | undefined;
        let savedTarget: string | undefined;
        try {
          const store = await loadCache();
          savedSource = await store.get<string>("popupSourceLang");
          savedTarget = await store.get<string>("popupTargetLang");
        } catch {}

        let source = savedSource || "auto";
        let target = savedTarget || "en";

        const detected = detectLanguage(text);
        if (detected && detected === target) {
          if (source !== "auto" && source !== detected) {
            target = source;
            source = detected;
          } else {
            target = pickFallbackTarget(detected, [source]);
          }
        } else if (detected && source !== "auto" && source !== detected) {
          source = "auto";
        }

        setTranslatedText("");
        setError(null);
        setIsEditing(false);
        setSourceLang(source);
        setTargetLang(target);
        setClipboardText(text);
      }
    } catch {
      setClipboardText("(Could not read clipboard)");
    }
  }, [setClipboardText, setSourceLang, setTargetLang, setTranslatedText, setError, setIsEditing]);

  useEffect(() => {
    if (initRef.current) return;
    initRef.current = true;

    const init = async () => {
      await loadFromStore();
      await readClipboard();
    };
    init();
  }, [loadFromStore, readClipboard]);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    (async () => {
      try {
        const { getCurrentWindow } = await import("@tauri-apps/api/window");
        const win = getCurrentWindow();
        unlisten = await win.listen("popup-refresh", async () => {
          reset();
          setReplaceError(null);
          await useSettingsStore.getState().loadFromStore();
          setIsEditing(false);
          setIsEditingInput(false);
          readClipboard();
        });
      } catch {}
    })();

    return () => {
      if (unlisten) unlisten();
    };
  }, [readClipboard, reset]);

  const doTranslate = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    const text = usePopupStore.getState().clipboardText;
    if (!text.trim() || text === "(Could not read clipboard)") {
      setIsTranslating(false);
      return;
    }

    const settingsState = useSettingsStore.getState();
    const api = settingsState.activeApi;
    const apiKey = settingsState.apiKeys[api];
    const isFree = isFreeProvider(api, settingsState.providerModes[api]);

    if (!apiKey && !isFree) {
      setError(
        `No API key for ${API_PROVIDERS.find((p) => p.id === api)?.name}`
      );
      return;
    }

    setIsTranslating(true);
    setError(null);
    setIsEditing(false);

    const { sourceLang: from, targetLang: to } = usePopupStore.getState();

    try {
      const result = await translateText(text, from, to, api, apiKey, isFree);
      if (requestId !== requestIdRef.current) return;

      const detected = result.detectedLanguage;
      if (from === "auto") setDetectedLanguage(detected);
      if (from === "auto" && detected && detected === to) {
        const fallback = pickFallbackTarget(detected, []);
        if (fallback !== to) {
          setTargetLang(fallback);
          return;
        }
      }

      setTranslatedText(result.translatedText);
    } catch (e) {
      if (requestId !== requestIdRef.current) return;
      setError(e instanceof Error ? e.message : String(e) || "Translation failed");
    } finally {
      if (requestId === requestIdRef.current) setIsTranslating(false);
    }
  }, [setTranslatedText, setIsTranslating, setError, setTargetLang, setDetectedLanguage]);

  useEffect(() => {
    if (usePopupStore.getState().isTranslationLocked()) return;
    if (clipboardText && clipboardText !== "(Could not read clipboard)") {
      if (isEditingInput) {
        if (retranslateTimerRef.current) clearTimeout(retranslateTimerRef.current);
        retranslateTimerRef.current = setTimeout(() => {
          doTranslate();
        }, 600);
        return () => {
          if (retranslateTimerRef.current) clearTimeout(retranslateTimerRef.current);
        };
      } else {
        doTranslate();
      }
    }
  }, [clipboardText, sourceLang, targetLang, activeApi, doTranslate, isEditingInput]);

  const sourceParagraphRef = useRef<HTMLParagraphElement>(null);
  const committedRef = useRef("");
  const commitTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const hasSource = !!clipboardText && clipboardText !== "(Could not read clipboard)";

  const highlight = useAlignedHighlight({
    sourceText: hasSource ? clipboardText : "",
    translatedText,
    selection: sourceSelection,
    sourceLang: sourceLang === "auto" ? detectedLanguage ?? "" : sourceLang,
    targetLang,
  });

  const resolvedSourceLang = sourceLang === "auto" ? detectedLanguage ?? "" : sourceLang;
  const reverse = useAlignedHighlight({
    sourceText: translatedText,
    translatedText: hasSource ? clipboardText : "",
    selection: targetSelection,
    sourceLang: targetLang,
    targetLang: resolvedSourceLang,
  });
  const reversePhraseRef = useRef(reverse.phrase);
  reversePhraseRef.current = reverse.phrase;

  useEffect(() => {
    const mark = sourceParagraphRef.current?.querySelector(".align-phrase, .align-sentence");
    mark?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [reverse.phrase, reverse.sentence]);

  const { sync, applyEdit: syncEdit, undo } = useEditSync({
    getSnapshot: () => {
      const st = usePopupStore.getState();
      return {
        source: st.clipboardText,
        translation: st.translatedText,
        sourceLang: st.sourceLang === "auto" ? st.detectedLanguage : st.sourceLang,
        targetLang: st.targetLang,
        selection: st.sourceSelection,
      };
    },
    write: (source, translation) => usePopupStore.getState().setSyncedTexts(source, translation),
    phrase: highlight.phrase,
    getHint: () => {
      const sel = usePopupStore.getState().targetSelection;
      const src = reversePhraseRef.current;
      return sel && src ? { source: src, target: sel } : null;
    },
    sourceText: clipboardText,
    isLocked: () => usePopupStore.getState().isTranslationLocked(),
  });

  const applyEdit = (newText: string) => {
    if (!hasSource) return;
    committedRef.current = newText;
    syncEdit(newText);
  };

  const flushEdit = () => {
    clearTimeout(commitTimerRef.current);
    if (isEditing && editText !== committedRef.current) applyEdit(editText);
  };

  const handleUndo = () => {
    const restored = undo();
    if (restored === null) return;
    committedRef.current = restored;
    if (isEditing) setEditText(restored);
  };

  useEffect(() => () => clearTimeout(commitTimerRef.current), []);

  useEffect(() => {
    if (isEditing && translatedText !== committedRef.current) {
      committedRef.current = translatedText;
      setEditText(translatedText);
    }
  }, [translatedText, isEditing]);

  const reportSourceSelection = () => {
    const sel = getElementSelection(sourceParagraphRef.current);
    if (sel) setSourceSelection(sel);
  };

  const pickSourceWordAt = (x: number, y: number) => {
    const el = sourceParagraphRef.current;
    if (!el || !hasSource) return;
    const doc = document as Document & {
      caretRangeFromPoint?: (x: number, y: number) => globalThis.Range | null;
      caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
    };
    let node: Node | null = null;
    let offset = 0;
    const r = doc.caretRangeFromPoint?.(x, y);
    if (r) {
      node = r.startContainer;
      offset = r.startOffset;
    } else {
      const p = doc.caretPositionFromPoint?.(x, y);
      if (p) {
        node = p.offsetNode;
        offset = p.offset;
      }
    }
    if (!node || !el.contains(node)) return;
    const pre = document.createRange();
    pre.selectNodeContents(el);
    pre.setEnd(node, offset);
    setSourceSelection(wordAt(clipboardText, pre.toString().length), true);
  };

  const handleCopy = async () => {
    const textToCopy = isEditing ? editText : translatedText;
    if (!textToCopy) return;
    try {
      const { writeText } = await import(
        "@tauri-apps/plugin-clipboard-manager"
      );
      await writeText(textToCopy);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      try {
        await navigator.clipboard.writeText(textToCopy);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      } catch {
        console.error("Failed to copy");
      }
    }
  };

  const handleReplace = async () => {
    const textToReplace = isEditing ? editText : translatedText;
    if (!textToReplace) return;
    try {
      try {
        const { writeText } = await import("@tauri-apps/plugin-clipboard-manager");
        await writeText(textToReplace);
      } catch {
        await navigator.clipboard.writeText(textToReplace);
      }
      const { invoke } = await import("@tauri-apps/api/core");
      try {
        await invoke("replace_selection");
      } catch (e) {
        setReplaceError(`Replace failed: ${typeof e === "string" ? e : (e as Error)?.message ?? e}`);
      }
    } catch {
      console.error("Failed to replace");
    }
  };

  const handleClose = async () => {
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke("close_popup_window", { restoreFocus: true });
    } catch {
      window.close();
    }
  };

  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    if (e.key === "Escape") {
      handleClose();
    }
  }, []);

  useEffect(() => {
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleKeyDown]);

  const saveLangPref = async (key: string, val: string) => {
    try {
      const store = await loadCache();
      await store.set(key, val);
      await store.save();
    } catch {}
  };

  const handleSaveKey = async () => {
    if (!keyInputValue.trim()) return;

    setKeySaveStatus("saving");
    const isValid = await validateApiKey(activeApi, keyInputValue);

    if (isValid) {
      setApiKey(activeApi, keyInputValue);
      await saveToStore();
      setKeySaveStatus("success");
      setTimeout(() => {
        setShowKeyInput(false);
        setKeySaveStatus("idle");
        setKeyInputValue("");
        doTranslate();
      }, 2000);
    } else {
      setKeySaveStatus("error");
      setTimeout(() => setKeySaveStatus("idle"), 3000);
    }
  };

  const handleStartEdit = () => {
    if (!translatedText) return;
    committedRef.current = translatedText;
    setEditText(translatedText);
    setIsEditing(true);
    setTimeout(() => {
      editTextareaRef.current?.focus();
    }, 50);
  };

  const handleTogglePin = async () => {
    try {
      const newState = !isPinned;
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke("set_popup_pinned", { pinned: newState });
      setIsPinned(newState);
    } catch {
      console.error("Failed to toggle pin");
    }
  };

  const handleOpenMain = async () => {
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const { emit } = await import("@tauri-apps/api/event");
      
      const textToSet = (clipboardText && clipboardText !== "(Could not read clipboard)") ? clipboardText : "";
      if (textToSet) {
        await emit("set-main-text", { text: textToSet, sourceLang, targetLang });
      }
      
      await invoke("open_main_window");
      await invoke("close_popup_window");
    } catch {
      console.error("Failed to open main window");
    }
  };

  return (
    <div
      className="flex flex-col select-none relative bg-surface text-foreground rounded-(--md-shape-md) overflow-clip"
      style={{ height: "100vh", minHeight: 0 }}
    >
      <ResizeHandles />
      <div
        data-tauri-drag-region
        className="flex items-center justify-between px-4 py-2 shrink-0 bg-surface-high border-b border-(--md-outline-variant) rounded-t-(--md-shape-md)"
      >
        <div className="flex items-center gap-2" data-tauri-drag-region>
          <GripHorizontal size={14} className="text-secondary" />
          <div
            className="w-5 h-5 rounded-full flex items-center justify-center p-0.5"
          >
            <Image src="/logo.webp" width={16} height={16} alt="Logo" className="w-full h-full object-contain" />
          </div>
          <span
            className="text-xs font-medium tracking-wide"
            data-tauri-drag-region
          >
            MoonTranslator
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={handleTogglePin}
            className={`md-icon-btn w-7 h-7 ${isPinned ? "text-primary" : "text-secondary"}`}
            title={isPinned ? "Unpin window" : "Pin window"}
          >
            {isPinned ? <Pin size={14} className="fill-current" /> : <PinOff size={14} />}
          </button>
          <button
            onClick={handleOpenMain}
            className="md-icon-btn w-7 h-7"
            title="Open in main window"
          >
            <SquareArrowOutUpRight size={14} />
          </button>
          <button
            onClick={handleClose}
            className="md-icon-btn w-7 h-7"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      <div
        className="flex items-center gap-2 px-4 py-2.5 shrink-0 border-b border-(--md-outline-variant) relative"
        style={{ zIndex: 30 }}
      >
        <div className={`flex-1 z-10 ${!isResetting ? "transition-all duration-300 ease-in-out" : ""} ${isSwapping ? "translate-x-49" : "translate-x-0"}`}>
          <LanguageSelector
            value={sourceLang}
            onChange={(val) => {
              setSourceLang(val);
              saveLangPref("popupSourceLang", val);
            }}
            showAutoDetect
            compact
          />
        </div>
        <button
          onClick={() => {
            if (isSwapping) return;
            setIsSwapping(true);
            
            setTimeout(() => {
              setIsSwapping(false);
              setIsResetting(true);
              const temp = sourceLang;
              setSourceLang(targetLang);
              setTargetLang(temp);
              saveLangPref("popupSourceLang", targetLang);
              saveLangPref("popupTargetLang", temp);
              
              setTimeout(() => {
                setIsResetting(false);
              }, 50);
            }, 300);
          }}
          disabled={sourceLang === "auto"}
          className={`md-icon-btn w-7 h-7 shrink-0 z-0 ${!isResetting ? "transition-all duration-300" : ""} ${isSwapping ? "rotate-180 scale-90 opacity-40" : "hover:scale-110"}`}
          title="Swap languages"
        >
          <ArrowRightLeft size={14} />
        </button>
        <div className={`flex-1 z-10 ${!isResetting ? "transition-all duration-300 ease-in-out" : ""} ${isSwapping ? "-translate-x-49" : "translate-x-0"}`}>
          <LanguageSelector
            value={targetLang}
            onChange={(val) => {
              setTargetLang(val);
              saveLangPref("popupTargetLang", val);
            }}
            compact
          />
        </div>
      </div>

      <div
        className="px-4 py-2.5 max-h-20 overflow-y-auto shrink-0 bg-surface-low border-b border-(--md-outline-variant) group relative"
      >
        {isEditingInput ? (
          <textarea
            ref={inputTextareaRef}
            value={clipboardText}
            onChange={(e) => {
              setClipboardText(e.target.value);
              // auto-resize to fit
              const el = e.target;
              el.style.height = 'auto';
              el.style.height = el.scrollHeight + 'px';
            }}
            onBlur={() => {
              if (!clipboardText.trim()) setIsEditingInput(false);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.stopPropagation();
                setIsEditingInput(false);
              }
            }}
            onSelect={(e) => {
              const { selectionStart: start, selectionEnd: end, value } = e.currentTarget;
              setSourceSelection(start !== end && value.slice(start, end).trim() ? { start, end } : null);
            }}
            className="w-full leading-snug text-xs text-secondary bg-transparent border-none outline-none resize-none select-text"
            rows={1}
            autoFocus
            onFocus={(e) => {
              // auto-resize on focus
              const el = e.target;
              el.style.height = 'auto';
              el.style.height = el.scrollHeight + 'px';
            }}
          />
        ) : (
          <p
            ref={sourceParagraphRef}
            className="leading-snug text-xs text-secondary cursor-text select-text whitespace-pre-wrap"
            onMouseUp={reportSourceSelection}
            onKeyUp={reportSourceSelection}
            onClick={(e) => {
              if (getElementSelection(sourceParagraphRef.current)) return;
              pickSourceWordAt(e.clientX, e.clientY);
            }}
            onDoubleClick={() => {
              setSourceSelection(null);
              setIsEditingInput(true);
              setTimeout(() => inputTextareaRef.current?.focus(), 50);
            }}
            title="Click a word or select text to highlight its translation, double-click to edit"
          >
            {hasSource ? (
              <HighlightedText
                text={clipboardText}
                marks={[
                  { range: reverse.sentence, className: "align-sentence" },
                  { range: reverse.phrase, className: "align-phrase" },
                  { range: sourceSelectionIsClick ? sourceSelection : null, className: "align-self" },
                ]}
              />
            ) : (
              clipboardText || "No clipboard text"
            )}
          </p>
        )}
      </div>

      <div className="flex-1 px-4 py-3 overflow-y-auto min-h-0">
        {isTranslating ? (
          <div className="flex flex-col gap-2">
            <div className="skeleton h-3.5 w-full" />
            <div className="skeleton h-3.5 w-3/4" />
          </div>
        ) : error ? (
          <div
            className="flex flex-col gap-2 p-3 text-xs bg-error-container text-error border border-error/20"
          >
            <div className="flex items-start gap-2">
              <TriangleAlert size={16} className="shrink-0 mt-0.5" />
              <span className="leading-snug wrap-break-word">{error}</span>
            </div>
            <div className="pl-5">
              <a 
                onClick={(e) => {
                  e.preventDefault();
                  import("@tauri-apps/plugin-shell").then(({ open }) => open("https://github.com/noxygalaxy/moontranslator/issues")).catch(() => window.open("https://github.com/noxygalaxy/moontranslator/issues", "_blank"));
                }}
                className="underline opacity-90 hover:opacity-100 transition-opacity text-[11px] text-error cursor-pointer"
              >
                Report this issue on GitHub
              </a>
            </div>
          </div>
        ) : isEditing ? (
          <textarea
            ref={editTextareaRef}
            value={editText}
            onChange={(e) => {
              const value = e.target.value;
              setEditText(value);
              clearTimeout(commitTimerRef.current);
              commitTimerRef.current = setTimeout(() => applyEdit(value), 1000);
            }}
            onBlur={flushEdit}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.stopPropagation();
                e.preventDefault();
                flushEdit();
                setIsEditing(false);
              }
            }}
            spellCheck={false}
            className="w-full h-full leading-snug text-[13px] text-foreground bg-transparent border-none outline-none resize-none select-text"
          />
        ) : (
          <div className="flex items-start gap-2">
            <div
              className="leading-snug text-[13px] text-foreground flex-1 min-w-0 whitespace-pre-wrap"
              onDoubleClick={handleStartEdit}
            >
              <InteractiveTranslatedText
                key={translatedText}
                translatedText={translatedText}
                onSelectAlternative={applyEdit}
                highlight={highlight}
                targetLang={targetLang}
                onPickRange={setTargetSelection}
                compact
              />
            </div>
            {translatedText && (
              <button
                onClick={handleStartEdit}
                className="md-icon-btn w-6 h-6 shrink-0 mt-px"
                title="Edit translation"
              >
                <Pencil size={12} />
              </button>
            )}
          </div>
        )}
      </div>

      {layoutFix && (
        <div className="px-4 py-1.5 shrink-0 text-[11px] text-secondary border-t border-(--md-outline-variant) flex items-center gap-2">
          <span className="flex-1 truncate" title={`${layoutFix.from} → ${layoutFix.to}`}>
            Layout fixed: “{layoutFix.from.length > 18 ? layoutFix.from.slice(0, 17) + "…" : layoutFix.from}” → “
            {layoutFix.to.length > 18 ? layoutFix.to.slice(0, 17) + "…" : layoutFix.to}”
          </span>
          <button
            onClick={() => {
              setClipboardText(layoutFix.original);
              setLayoutFix(null);
            }}
            className="shrink-0 underline text-primary hover:opacity-80"
            title="Use the text exactly as copied"
          >
            Undo
          </button>
        </div>
      )}

      {replaceError && (
        <div className="px-4 py-1.5 shrink-0 text-[11px] text-error border-t border-(--md-outline-variant) flex items-start gap-2">
          <span className="flex-1 leading-snug">{replaceError}</span>
          <button onClick={() => setReplaceError(null)} className="shrink-0 opacity-80 hover:opacity-100" title="Dismiss">
            <X size={12} />
          </button>
        </div>
      )}

      {sync.status !== "idle" && (
        <div className="px-4 py-1.5 shrink-0 text-[11px] text-secondary border-t border-(--md-outline-variant)">
          <SyncStatus sync={sync} onUndo={handleUndo} compact />
        </div>
      )}

      {showKeyInput && !isFreeMode && (
        <div
          className="px-4 py-2.5 shrink-0 bg-surface-high border-t border-(--md-outline-variant)"
        >
          <div className="flex items-center gap-2">
            <input
              type="password"
              value={keyInputValue}
              onChange={(e) => setKeyInputValue(e.target.value)}
              placeholder={activeApi === "lara" ? "ID,Secret" : "Enter API key..."}
              className="flex-1 text-xs focus:outline-none bg-surface-highest text-foreground border border-(--md-outline-variant) rounded-(--md-shape-sm) px-3 py-2"
              autoFocus
              data-form-type="other"
            />
            <button
              onClick={handleSaveKey}
              disabled={keySaveStatus === "saving"}
              className="md-btn-tonal h-8 px-3 text-[11px] rounded-(--md-shape-sm)"
            >
              {keySaveStatus === "saving" ? (
                <Loader2 size={12} className="animate-spin" />
              ) : keySaveStatus === "success" ? (
                <span className="flex items-center gap-1"><Check size={12} /> Saved</span>
              ) : keySaveStatus === "error" ? (
                <span className="flex items-center gap-1"><X size={12} /> Invalid</span>
              ) : (
                "Save"
              )}
            </button>
            <button
              onClick={() => {
                setShowKeyInput(false);
                setKeyInputValue("");
                setKeySaveStatus("idle");
              }}
              className="text-xs text-secondary bg-transparent border-none cursor-pointer py-1 px-2"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      <div
        className="flex items-center justify-between px-4 py-2 shrink-0 bg-surface-high border-t border-(--md-outline-variant) rounded-b-(--md-shape-md)"
      >
        <div className="flex items-center gap-2">
          <div ref={translatorSelectRef} className="relative">
            <button
              ref={translatorBtnRef}
              onClick={() => {
                const newState = !isTranslatorSelectOpen;
                setIsTranslatorSelectOpen(newState);
              }}
              className="flex items-center justify-between font-medium outline-none state-layer gap-2 cursor-pointer bg-surface-high text-secondary border border-(--md-outline-variant) rounded-(--md-shape-sm) py-1.5 pl-3 pr-2 text-xs transition-all"
            >
              <span>
                {API_PROVIDERS.find((p) => p.id === activeApi)?.name || "Select API"}
              </span>
              <ChevronUp
                size={14}
                className={`text-secondary transition-transform duration-200 ${
                  isTranslatorSelectOpen ? "rotate-0" : "rotate-180"
                }`}
              />
            </button>

            <DropdownPortal
              anchorRef={translatorBtnRef}
              isOpen={isTranslatorSelectOpen}
              minWidth={144}
            >
              <div ref={translatorPortalRef}>
                <div
                  className={`overflow-hidden shadow-xl transition-all duration-200 ease-out origin-bottom border border-(--md-outline-variant) bg-surface-highest rounded-(--md-shape-md) ${
                    isTranslatorSelectOpen
                      ? "max-h-50 opacity-100 pointer-events-auto"
                      : "max-h-0 opacity-0 pointer-events-none"
                  }`}
                >
                  <div className="flex flex-col py-1 px-1">
                    {API_PROVIDERS.map((p) => {
                      const isSelected = activeApi === p.id;
                      return (
                        <button
                          key={p.id}
                          onClick={async () => {
                            useTranslatorStore.getState().setActiveApi(p.id);
                            setActiveApi(p.id);
                            await saveToStore();
                            setIsTranslatorSelectOpen(false);
                          }}
                          className={`flex items-center justify-between px-3 py-2 mb-0.5 rounded-full text-left w-full hover:bg-[rgba(255,255,255,0.08)] transition-colors text-xs ${
                            isSelected
                              ? "text-primary font-semibold"
                              : "text-foreground font-normal"
                          }`}
                        >
                          {p.name}
                          {isSelected && <Check size={14} className="text-primary" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </DropdownPortal>
          </div>
          
          {!isFreeMode && (
            <button
              onClick={() => setShowKeyInput(!showKeyInput)}
              className="md-icon-btn w-7 h-7"
            >
              <Key size={12} />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleReplace}
            disabled={!translatedText && !editText}
            className={`md-chip h-7 px-3 text-[11px] ${!translatedText && !editText ? "opacity-38" : ""}`}
          >
            <ArrowRightLeft size={12} />
            Replace
          </button>
          <button
            onClick={handleCopy}
            disabled={!translatedText && !editText}
            className={`md-chip h-7 px-3 text-[11px] ${!translatedText && !editText ? "opacity-38" : ""}`}
            style={copied ? {
              background: "var(--md-primary-container)",
              color: "var(--md-on-primary-container)",
              borderColor: "transparent",
            } : undefined}
          >
            {copied ? <Check size={12} /> : <Copy size={12} />}
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
      </div>
    </div>
  );
}