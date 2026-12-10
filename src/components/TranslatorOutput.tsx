"use client";

import { useTranslatorStore } from "@/store/translatorStore";
import { Copy, Check, TriangleAlert, Pencil } from "lucide-react";
import { useState, useRef, useEffect } from "react";
import InteractiveTranslatedText from "@/components/InteractiveTranslatedText";
import SyncStatus from "@/components/SyncStatus";
import { useAlignedHighlight } from "@/hooks/useAlignedHighlight";
import { useEditSync } from "@/hooks/useEditSync";

export default function TranslatorOutput() {
  const { translatedText, isTranslating, error, sourceText } = useTranslatorStore();
  const sourceSelection = useTranslatorStore((s) => s.sourceSelection);
  const sourceLang = useTranslatorStore((s) => s.sourceLang);
  const targetLang = useTranslatorStore((s) => s.targetLang);
  const detectedLanguage = useTranslatorStore((s) => s.detectedLanguage);
  const resolvedSourceLang = sourceLang === "auto" ? detectedLanguage ?? "" : sourceLang;

  const highlight = useAlignedHighlight({
    sourceText,
    translatedText,
    selection: sourceSelection,
    sourceLang: resolvedSourceLang,
    targetLang,
  });
  const [copied, setCopied] = useState(false);

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const committedRef = useRef("");
  const commitTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const editorRef = useRef<HTMLTextAreaElement>(null);

  const { sync, applyEdit: syncEdit, undo } = useEditSync({
    getSnapshot: () => {
      const st = useTranslatorStore.getState();
      return {
        source: st.sourceText,
        translation: st.translatedText,
        sourceLang: st.sourceLang === "auto" ? st.detectedLanguage : st.sourceLang,
        targetLang: st.targetLang,
        selection: st.sourceSelection,
      };
    },
    write: (source, translation) => useTranslatorStore.getState().setSyncedTexts(source, translation),
    phrase: highlight.phrase,
    getHint: () => {
      const st = useTranslatorStore.getState();
      if (st.targetSelection && st.sourceMatch) {
        return { source: st.sourceMatch, target: st.targetSelection };
      }
      return null;
    },
    sourceText,
    isLocked: () => useTranslatorStore.getState().isTranslationLocked(),
  });

  const applyEdit = (newText: string) => {
    committedRef.current = newText;
    syncEdit(newText);
  };

  const undoSync = () => {
    const restored = undo();
    if (restored === null) return;
    committedRef.current = restored;
    if (editing) setDraft(restored);
  };

  const flushDraft = () => {
    clearTimeout(commitTimerRef.current);
    if (draft !== committedRef.current) applyEdit(draft);
  };

  const startEditing = () => {
    if (!translatedText || isTranslating) return;
    committedRef.current = translatedText;
    setDraft(translatedText);
    setEditing(true);
    setTimeout(() => editorRef.current?.focus(), 30);
  };

  const stopEditing = () => {
    flushDraft();
    setEditing(false);
  };

  useEffect(() => {
    if (editing && translatedText !== committedRef.current) {
      committedRef.current = translatedText;
      setDraft(translatedText);
    }
  }, [translatedText, editing]);

  useEffect(() => () => clearTimeout(commitTimerRef.current), []);

  const handleCopy = async () => {
    const text = editing ? draft : translatedText;
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      try {
        const { writeText } = await import(
          "@tauri-apps/plugin-clipboard-manager"
        );
        await writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      } catch (e) {
        console.error("Failed to copy:", e);
      }
    }
  };

  return (
    <div className="flex flex-col flex-1 min-h-0 relative overflow-hidden" style={{ background: "transparent" }}>
      <div className="flex-1 p-5 min-h-0 overflow-y-auto overflow-x-hidden break-words text-[15px] leading-relaxed tracking-wide text-foreground">
        {isTranslating ? (
          <div className="flex flex-col gap-3 animate-fade-in">
            <div className="skeleton h-4 w-full" />
            <div className="skeleton h-4 w-4/5" />
            <div className="skeleton h-4 w-3/5" />
          </div>
        ) : error ? (
          <div className="flex flex-col gap-3 p-4 text-sm animate-fade-in bg-error-container text-error rounded-(--md-shape-md) border border-error/20">
            <div className="flex items-start gap-3">
              <TriangleAlert size={18} className="shrink-0 mt-0.5" />
              <span className="leading-snug wrap-break-word">{error}</span>
            </div>
            <div className="mt-1 pl-7">
              <a
                href="https://github.com/noxygalaxy/moontranslator/issues"
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs underline hover:opacity-80 transition-opacity text-error"
              >
                Report this issue on GitHub
              </a>
            </div>
          </div>
        ) : editing ? (
          <textarea
            ref={editorRef}
            value={draft}
            onChange={(e) => {
              const value = e.target.value;
              setDraft(value);
              clearTimeout(commitTimerRef.current);
              commitTimerRef.current = setTimeout(() => applyEdit(value), 1000);
            }}
            onBlur={flushDraft}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                stopEditing();
              }
            }}
            spellCheck={false}
            className="w-full h-full min-h-full resize-none bg-transparent outline-none text-[15px] leading-relaxed tracking-wide text-foreground caret-primary"
          />
        ) : translatedText ? (
          <div
            key={translatedText}
            className="animate-fade-in relative whitespace-pre-wrap"
            onDoubleClick={startEditing}
            title="Click a word for alternatives, double-click to edit"
          >
            <InteractiveTranslatedText
              translatedText={translatedText}
              onSelectAlternative={(alt) => applyEdit(alt)}
              highlight={highlight}
              targetLang={targetLang}
              onPickRange={(r) => useTranslatorStore.getState().setTargetSelection(r)}
            />
          </div>
        ) : (
          <div
            className="text-[15px] leading-relaxed tracking-wide"
            style={{
              color: "var(--md-on-surface-variant)",
              opacity: 0.5,
            }}
          >
            Translation will appear here...
          </div>
        )}
      </div>

      {translatedText && !isTranslating && (
        <div className="shrink-0 flex items-center justify-between gap-3 px-6 py-3 pb-6">
          <div className="min-w-0 flex-1 text-xs text-secondary">
            <SyncStatus sync={sync} onUndo={undoSync} />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={editing ? stopEditing : startEditing}
              className="md-chip state-layer"
              title={editing ? "Finish editing (Esc)" : "Edit translation — changes are carried into the source"}
              style={
                editing
                  ? {
                      background: "var(--md-primary-container)",
                      color: "var(--md-on-primary-container)",
                      borderColor: "transparent",
                    }
                  : { background: "var(--md-surface-container-high)", borderColor: "transparent" }
              }
            >
              {editing ? <Check size={16} /> : <Pencil size={16} />}
              {editing ? "Done" : "Edit"}
            </button>

            <button
              onClick={handleCopy}
              className="md-chip state-layer"
              style={
                copied
                  ? {
                      background: "var(--md-primary-container)",
                      color: "var(--md-on-primary-container)",
                      borderColor: "transparent",
                    }
                  : {
                      background: "var(--md-surface-container-high)",
                      borderColor: "transparent",
                    }
              }
            >
              {copied ? (
                <>
                  <Check size={16} />
                  Copied!
                </>
              ) : (
                <>
                  <Copy size={16} />
                  Copy
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
