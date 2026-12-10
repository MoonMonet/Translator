"use client";

import { Sparkles } from "lucide-react";
import { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import type { Range } from "@/lib/align";
import { quickTranslate } from "@/lib/quickTranslate";
import SynonymsSection from "@/components/SynonymsSection";
import { getElementSelection, type AlignHighlight } from "@/hooks/useAlignedHighlight";

const overlaps = (r: Range | null, start: number, end: number) =>
  !!r && start < r.end && end > r.start;

function WordTokenWithPopup({
  token,
  isOpen,
  isClosing,
  onClick,
  onSelectAlternative,
  wordState,
  highlightClass = "",
  compact = false,
  lang,
}: {
  highlightClass?: string;
  compact?: boolean;
  lang: string;
  token: string;
  isOpen: boolean;
  isClosing: boolean;
  onClick: () => void;
  onSelectAlternative: (replacement: string) => void;
  wordState?: { loading: boolean; alts: string[] };
}) {
  const tokenRef = useRef<HTMLSpanElement>(null);
  const [popupStyle, setPopupStyle] = useState<React.CSSProperties>({});
  const [custom, setCustom] = useState("");
  const popupWidth = compact ? 232 : 272;
  const cleanToken = token.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");

  useEffect(() => {
    if (isOpen && tokenRef.current) {
      const rect = tokenRef.current.getBoundingClientRect();
      const margin = 8;
      const width = Math.min(popupWidth, window.innerWidth - margin * 2);
      const left = Math.min(Math.max(margin, rect.left), window.innerWidth - width - margin);
      const below = window.innerHeight - rect.bottom - margin;
      const above = rect.top - margin;
      if (below >= 180 || below >= above) {
        setPopupStyle({ left, width, top: rect.bottom + 6, maxHeight: below - 6 });
      } else {
        setPopupStyle({ left, width, bottom: window.innerHeight - rect.top + 6, maxHeight: above - 6 });
      }
    }
  }, [isOpen, popupWidth]);

  return (
    <span ref={tokenRef} className={`relative inline-block max-w-full break-words [overflow-wrap:anywhere] ${highlightClass}`}>
      <span
        onClick={onClick}
        className={`transition-all duration-150 rounded px-0.5 -mx-0.5 cursor-pointer inline ${
          isOpen
            ? "text-[var(--md-primary)] bg-[var(--md-primary-container)]/70 font-medium"
            : "hover:text-[var(--md-primary)] hover:bg-[var(--md-primary-container)]/40"
        }`}
      >
        {token}
      </span>

      {isOpen && typeof document !== "undefined" && createPortal(
        <div
          data-word-popup
          style={{ ...popupStyle, position: "fixed", zIndex: 9999, boxShadow: "var(--md-elevation-3)" }}
          className={`overflow-y-auto rounded-xl ${compact ? "p-2.5" : "p-3"} shadow-xl whitespace-normal text-foreground border border-[var(--md-outline-variant)]/30 bg-[var(--md-surface-container-high)] backdrop-blur-xl ${
            isClosing ? "animate-collapse-morph" : "animate-expand-morph"
          }`}
        >
          <div className="flex items-center justify-between text-xs font-semibold pb-2 border-b border-[var(--md-outline-variant)]/20 text-[var(--md-primary)]">
            <div className="flex items-center gap-1.5 overflow-hidden">
              <Sparkles size={13} className="shrink-0" />
              <span className="truncate">{token}</span>
            </div>
          </div>

          {cleanToken && (
            <div className="pt-2.5">
              <SynonymsSection word={cleanToken} lang={lang} onPick={onSelectAlternative} compact={compact} />
            </div>
          )}

          {(wordState?.loading || (wordState?.alts && wordState.alts.length > 0)) && (
          <div className="pt-2.5">
            <div className="text-[11px] font-medium opacity-80 mb-1.5" style={{ color: "var(--md-on-surface-variant)" }}>
              Translations
            </div>
            {wordState?.loading ? (
              <div className="flex flex-col gap-1.5 py-1">
                <div className="skeleton h-5 w-full rounded-md" />
                <div className="skeleton h-5 w-3/4 rounded-md" />
              </div>
            ) : wordState?.alts && wordState.alts.length > 0 ? (
              <div
                className={
                  wordState.alts.length > 3
                    ? "grid grid-cols-2 gap-1.5 max-h-40 overflow-y-auto"
                    : "flex flex-wrap gap-1.5 max-h-40 overflow-y-auto"
                }
              >
                {wordState.alts.map((alt, altIdx) => (
                  <button
                    key={altIdx}
                    type="button"
                    onClick={() => onSelectAlternative(alt)}
                    className="text-left px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[var(--md-surface-container-highest)] hover:bg-[var(--md-primary-container)] hover:text-[var(--md-on-primary-container)] transition-all cursor-pointer truncate"
                    title={`Use "${alt}"`}
                  >
                    {alt}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
          )}

          <form
            className="pt-2.5 mt-2.5 border-t border-[var(--md-outline-variant)]/20"
            onSubmit={(e) => {
              e.preventDefault();
              if (custom.trim()) onSelectAlternative(custom.trim());
            }}
          >
            <input
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => e.stopPropagation()}
              autoFocus={false}
              placeholder="Your own word… (Enter)"
              className="w-full px-2.5 py-1.5 rounded-lg text-xs bg-[var(--md-surface-container-highest)] text-foreground outline-none border border-transparent focus:border-[var(--md-primary)]"
            />
          </form>
        </div>,
        document.body
      )}
    </span>
  );
}

export default function InteractiveTranslatedText({
  translatedText,
  onSelectAlternative,
  highlight,
  targetLang,
  compact = false,
  onPickRange,
}: {
  translatedText: string;
  onSelectAlternative: (newText: string) => void;
  highlight: AlignHighlight;
  targetLang: string;
  compact?: boolean;
  onPickRange?: (range: Range | null) => void;
}) {
  const [activeWordIdx, setActiveWordIdx] = useState<number | null>(null);
  const [closingWordIdx, setClosingWordIdx] = useState<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [wordAltsMap, setWordAltsMap] = useState<Record<number, { loading: boolean; alts: string[] }>>({});

  const tokens = translatedText.split(/(\s+)/);
  const offsets: number[] = [];
  {
    let pos = 0;
    for (const t of tokens) {
      offsets.push(pos);
      pos += t.length;
    }
  }

  const highlightClass = (idx: number) => {
    const start = offsets[idx];
    const end = start + tokens[idx].length;
    if (overlaps(highlight.phrase, start, end)) {
      if (/^\s+$/.test(tokens[idx]) && !(start >= highlight.phrase!.start && end <= highlight.phrase!.end)) {
        return overlaps(highlight.sentence, start, end) ? "align-sentence" : "";
      }
      return "align-phrase";
    }
    if (overlaps(highlight.sentence, start, end)) {
      if (/^\s+$/.test(tokens[idx]) && !(start >= highlight.sentence!.start && end <= highlight.sentence!.end)) {
        return "";
      }
      return "align-sentence";
    }
    return "";
  };

  const scrollTarget = highlight.phrase ?? highlight.sentence;
  useEffect(() => {
    if (!scrollTarget) return;
    const el = containerRef.current?.querySelector(".align-phrase, .align-sentence");
    el?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [scrollTarget?.start, scrollTarget?.end]);

  const closePopup = (idxToClose?: number) => {
    const target = idxToClose ?? activeWordIdx;
    if (target === null) return;
    setClosingWordIdx(target);
    setTimeout(() => {
      setActiveWordIdx(null);
      setClosingWordIdx(null);
    }, 180);
  };

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Element;
      if (target.closest?.("[data-word-popup]")) return;
      if (containerRef.current && !containerRef.current.contains(target)) {
        closePopup();
      }
    };
    const handleScroll = (e: Event) => {
      const target = e.target as Element | null;
      if (target?.closest?.("[data-word-popup]")) return;
      if (activeWordIdx !== null) closePopup();
    };
    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("scroll", handleScroll, true);
    window.addEventListener("resize", handleScroll);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("scroll", handleScroll, true);
      window.removeEventListener("resize", handleScroll);
    };
  }, [activeWordIdx]);

  const fetchWordAlternatives = async (wordIdx: number, wordToken: string) => {
    const cleanWord = wordToken.replace(/[^\p{L}\p{N}]/gu, "").trim();
    if (!cleanWord) return;

    setWordAltsMap((prev) => ({ ...prev, [wordIdx]: { loading: true, alts: [] } }));

    try {
      const result = await quickTranslate(cleanWord, "auto", targetLang || "en");

      const uniqueAlts = Array.from(
        new Set(
          result.candidates
            .map((s) => s.trim())
            .filter((s) => s.length > 0 && s.toLowerCase() !== cleanWord.toLowerCase())
        )
      );

      setWordAltsMap((prev) => ({
        ...prev,
        [wordIdx]: { loading: false, alts: uniqueAlts },
      }));
    } catch {
      setWordAltsMap((prev) => ({
        ...prev,
        [wordIdx]: { loading: false, alts: [] },
      }));
    }
  };

  const handleWordClick = (wordIdx: number, wordToken: string) => {
    const lead = (wordToken.match(/^[^\p{L}\p{N}]*/u)?.[0] ?? "").length;
    const core = wordToken.slice(lead).replace(/[^\p{L}\p{N}]+$/u, "");
    if (core) {
      const start = offsets[wordIdx] + lead;
      onPickRange?.({ start, end: start + core.length });
    }
    if (activeWordIdx === wordIdx) {
      closePopup(wordIdx);
    } else {
      setClosingWordIdx(null);
      setActiveWordIdx(wordIdx);
      if (!wordAltsMap[wordIdx]) {
        fetchWordAlternatives(wordIdx, wordToken);
      }
    }
  };

  const handleWordSelect = (wordIdx: number, replacement: string) => {
    const newTokens = [...tokens];
    const m = tokens[wordIdx].match(/^([^\p{L}\p{N}]*)([\s\S]*?)([^\p{L}\p{N}]*)$/u);
    let rep = replacement.trim();
    const core = m?.[2] ?? "";
    if (core && rep && core[0] !== core[0].toLowerCase() && rep[0] === rep[0].toLowerCase()) {
      rep = rep[0].toUpperCase() + rep.slice(1);
    }
    newTokens[wordIdx] = m && m[2] && !/^[^\p{L}\p{N}]/u.test(rep) && !/[^\p{L}\p{N}]$/u.test(rep)
      ? m[1] + rep + m[3]
      : rep;
    onSelectAlternative(newTokens.join(""));
    closePopup(wordIdx);
  };

  return (
    <div
      ref={containerRef}
      className="relative w-full leading-relaxed break-words [overflow-wrap:anywhere] select-text"
      onMouseUp={() => {
        const r = getElementSelection(containerRef.current);
        if (r) onPickRange?.(r);
      }}
    >
      {tokens.map((token, idx) => {
        const isWhitespace = /^\s+$/.test(token);
        const mark = highlightClass(idx);
        if (isWhitespace) {
          return <span key={idx} className={mark}>{token}</span>;
        }

        const isActive = activeWordIdx === idx;
        const isClosing = closingWordIdx === idx;
        const isOpen = isActive || isClosing;

        return (
          <WordTokenWithPopup
            key={idx}
            token={token}
            isOpen={isOpen}
            isClosing={isClosing}
            onClick={() => handleWordClick(idx, token)}
            onSelectAlternative={(replacement) => handleWordSelect(idx, replacement)}
            wordState={wordAltsMap[idx]}
            highlightClass={mark}
            compact={compact}
            lang={targetLang}
          />
        );
      })}
    </div>
  );
}

