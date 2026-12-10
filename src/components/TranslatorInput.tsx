"use client";

import { useTranslatorStore } from "@/store/translatorStore";
import { useRef, useEffect, useLayoutEffect, useState } from "react";
import { X } from "lucide-react";
import { wordAt } from "@/lib/align";
import { useAlignedHighlight } from "@/hooks/useAlignedHighlight";
import HighlightedText from "@/components/HighlightedText";

export default function TranslatorInput() {
  const {
    sourceText,
    setSourceText,
    charCount,
    wordCount,
    clearAll,
    setSourceSelection,
    translatedText,
    targetSelection,
    sourceSelection,
    sourceSelectionIsClick,
    sourceLang,
    targetLang,
    detectedLanguage,
    setSourceMatch,
  } = useTranslatorStore();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const lastInputRef = useRef<"mouse" | "key">("key");
  const [box, setBox] = useState({ width: 0, height: 0 });

  const reverse = useAlignedHighlight({
    sourceText: translatedText,
    translatedText: sourceText,
    selection: targetSelection,
    sourceLang: targetLang,
    targetLang: sourceLang === "auto" ? detectedLanguage ?? "" : sourceLang,
  });

  useEffect(() => {
    setSourceMatch(targetSelection ? reverse.phrase : null);
  }, [reverse.phrase, targetSelection, setSourceMatch]);

  useEffect(() => {
    let mounted = true;
    let unlisten: (() => void) | undefined;
    (async () => {
      try {
        const { listen } = await import("@tauri-apps/api/event");
        const fn = await listen("focus-input", () => textareaRef.current?.focus());
        if (mounted) unlisten = fn;
        else fn();
      } catch {}
    })();
    return () => {
      mounted = false;
      unlisten?.();
    };
  }, []);

  useLayoutEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    const update = () => setBox({ width: ta.clientWidth, height: ta.clientHeight });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(ta);
    return () => ro.disconnect();
  }, []);

  const syncScroll = () => {
    if (backdropRef.current && textareaRef.current) {
      backdropRef.current.scrollTop = textareaRef.current.scrollTop;
    }
  };
  useEffect(syncScroll, [sourceText, reverse.sentence, reverse.phrase]);

  const reportSelection = (el: HTMLTextAreaElement) => {
    const { selectionStart: start, selectionEnd: end, value } = el;
    if (start !== end) {
      setSourceSelection(value.slice(start, end).trim() ? { start, end } : null);
    } else if (lastInputRef.current === "mouse") {
      setSourceSelection(wordAt(value, start), true);
    } else {
      setSourceSelection(null);
    }
  };

  const hasMarks = !!(reverse.sentence || reverse.phrase || (sourceSelection && sourceSelectionIsClick));

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <div className="relative flex-1 min-h-0 flex">
        {hasMarks && (
          <div
            ref={backdropRef}
            aria-hidden
            className="align-backdrop absolute left-0 top-0 overflow-hidden pointer-events-none whitespace-pre-wrap break-words p-5 text-[15px] leading-relaxed tracking-wide"
            style={{ width: box.width, height: box.height, overflowWrap: "break-word" }}
          >
            <HighlightedText
              text={sourceText + "​"}
              marks={[
                { range: reverse.sentence, className: "align-sentence" },
                { range: reverse.phrase, className: "align-phrase" },
                { range: sourceSelectionIsClick ? sourceSelection : null, className: "align-self" },
              ]}
            />
          </div>
        )}
        <textarea
          ref={textareaRef}
          value={sourceText}
          onChange={(e) => setSourceText(e.target.value)}
          onSelect={(e) => reportSelection(e.currentTarget)}
          onMouseDown={() => (lastInputRef.current = "mouse")}
          onKeyDown={() => (lastInputRef.current = "key")}
          onScroll={syncScroll}
          placeholder="Enter text to translate..."
          className="relative flex-1 w-full resize-none focus:outline-none min-h-0 bg-transparent text-foreground p-5 text-[15px] leading-relaxed tracking-wide caret-primary"
          spellCheck={false}
          autoFocus
        />
      </div>
      <div
        className="flex items-center justify-between px-6 py-3 shrink-0 opacity-80"
      >
        <div
          className="flex items-center gap-3 text-xs font-mono text-secondary tracking-widest"
        >
          <span>{charCount} chars</span>
          <span className="text-(--md-outline-variant)">•</span>
          <span>{wordCount} words</span>
        </div>
        {sourceText ? (
          <button
            onClick={() => clearAll()}
            className="md-icon-btn state-layer animate-fade-in w-9 h-9"
            title="Clear text"
          >
            <X size={16} />
          </button>
        ) : (
          <div className="w-9 h-9" />
        )}
      </div>
    </div>
  );
}
