"use client";

import { useTranslatorStore } from "@/store/translatorStore";
import { useRef, useEffect, useLayoutEffect, useState } from "react";
import { X, Undo2, Keyboard } from "lucide-react";
import { fixKeyboardLayout, switchSystemLayout as switchOsLayout } from "@/lib/layout";
import { useSettingsStore } from "@/store/settingsStore";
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

  const [layoutNotice, setLayoutNotice] = useState<{ from: string; to: string; changes: { from: string; to: string }[] } | null>(null);
  const layoutOffRef = useRef(false);
  const layoutStreakRef = useRef(false);
  const layoutTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  const applyLayoutFix = (text: string, completeOnly: boolean, caret?: { start: number; end: number }) => {
    const settings = useSettingsStore.getState();
    if (!settings.autoFixLayout || layoutOffRef.current) return false;
    const fix = fixKeyboardLayout(text, {
      minRun: layoutStreakRef.current ? 1 : 2,
      onlyCompleteWords: completeOnly,
    });
    if (!fix) return false;
    layoutStreakRef.current = true;
    setSourceText(fix.text);
    if (settings.switchSystemLayout) switchOsLayout(fix.to);
    const last = fix.changes[fix.changes.length - 1];
    setLayoutNotice((prev) => ({
      from: last.from,
      to: last.to,
      changes: [...(prev?.changes ?? []), ...fix.changes],
    }));
    if (caret) {
      requestAnimationFrame(() => textareaRef.current?.setSelectionRange(caret.start, caret.end));
    }
    return true;
  };

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const el = e.target;
    const text = el.value;
    const caret = { start: el.selectionStart, end: el.selectionEnd };
    clearTimeout(layoutTimerRef.current);
    if (!text.trim()) {
      layoutOffRef.current = false;
      layoutStreakRef.current = false;
      setLayoutNotice(null);
    }
    const pasted = (e.nativeEvent as InputEvent).inputType === "insertFromPaste";
    if (applyLayoutFix(text, !pasted, caret)) return;
    setSourceText(text);
    layoutTimerRef.current = setTimeout(() => {
      const ta = textareaRef.current;
      const current = useTranslatorStore.getState().sourceText;
      applyLayoutFix(current, false, ta ? { start: ta.selectionStart, end: ta.selectionEnd } : undefined);
    }, 500);
  };

  const undoLayoutFix = () => {
    if (!layoutNotice) return;
    layoutOffRef.current = true;
    layoutStreakRef.current = false;
    let text = useTranslatorStore.getState().sourceText;
    for (const c of [...layoutNotice.changes].reverse()) {
      const at = text.lastIndexOf(c.to);
      if (at >= 0) text = text.slice(0, at) + c.from + text.slice(at + c.to.length);
    }
    setSourceText(text);
    setLayoutNotice(null);
  };

  useEffect(() => () => clearTimeout(layoutTimerRef.current), []);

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
          onChange={handleChange}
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
        {layoutNotice ? (
          <div className="flex items-center gap-2 text-xs text-secondary min-w-0 animate-fade-in">
            <Keyboard size={14} className="shrink-0" />
            <span className="truncate" title={`${layoutNotice.from} → ${layoutNotice.to}`}>
              Layout fixed: “{layoutNotice.from.length > 24 ? layoutNotice.from.slice(0, 23) + "…" : layoutNotice.from}” →
              “{layoutNotice.to.length > 24 ? layoutNotice.to.slice(0, 23) + "…" : layoutNotice.to}”
            </span>
            <button
              onClick={undoLayoutFix}
              className="flex items-center gap-1 shrink-0 underline text-primary hover:opacity-80"
              title="Keep the text as typed"
            >
              <Undo2 size={13} /> Undo
            </button>
          </div>
        ) : (
          <div
            className="flex items-center gap-3 text-xs font-mono text-secondary tracking-widest"
          >
            <span>{charCount} chars</span>
            <span className="text-(--md-outline-variant)">•</span>
            <span>{wordCount} words</span>
          </div>
        )}
        {sourceText ? (
          <button
            onClick={() => {
              clearAll();
              layoutOffRef.current = false;
              layoutStreakRef.current = false;
              setLayoutNotice(null);
            }}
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
