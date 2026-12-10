"use client";

import { useEffect, useMemo, useState } from "react";
import { alignSentences, findPhrase, type Range } from "@/lib/align";
import { quickTranslate, getCachedQuick } from "@/lib/quickTranslate";

export interface AlignHighlight {
  sentence: Range | null;
  phrase: Range | null;
}

export function useAlignedHighlight(params: {
  sourceText: string;
  translatedText: string;
  selection: Range | null;
  sourceLang: string;
  targetLang: string;
}): AlignHighlight {
  const { sourceText, translatedText, selection, sourceLang: srcLang, targetLang } = params;
  const [phrase, setPhrase] = useState<{ key: string; range: Range | null } | null>(null);

  const sentence = useMemo(() => {
    if (!selection || !translatedText) return null;
    return alignSentences(sourceText, translatedText, selection, srcLang, targetLang);
  }, [selection, sourceText, translatedText, srcLang, targetLang]);

  const selected = selection ? sourceText.slice(selection.start, selection.end).trim() : "";
  const phraseKey = `${srcLang}|${targetLang}|${selected}|${translatedText}`;

  useEffect(() => {
    if (!selected || !translatedText || !sentence) return;
    if (selected.length > 300) return;

    let cancelled = false;
    const apply = (candidates: string[]) => {
      if (cancelled) return;
      setPhrase({ key: phraseKey, range: findPhrase(translatedText, candidates, sentence) });
    };

    const cached = getCachedQuick(selected, srcLang, targetLang || "en");
    if (cached) {
      apply(cached.candidates);
      return () => {
        cancelled = true;
      };
    }

    const timer = setTimeout(async () => {
      try {
        const result = await quickTranslate(selected, srcLang, targetLang || "en");
        apply(result.candidates);
      } catch {
        apply([]);
      }
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [phraseKey, selected, translatedText, sentence, srcLang, targetLang]);

  return {
    sentence,
    phrase: phrase && phrase.key === phraseKey ? phrase.range : null,
  };
}

export function getElementSelection(el: HTMLElement | null): Range | null {
  if (!el || typeof window === "undefined") return null;
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;
  const range = sel.getRangeAt(0);
  if (!el.contains(range.startContainer) || !el.contains(range.endContainer)) return null;
  const pre = document.createRange();
  pre.selectNodeContents(el);
  pre.setEnd(range.startContainer, range.startOffset);
  const start = pre.toString().length;
  const text = range.toString();
  if (!text.trim()) return null;
  return { start, end: start + text.length };
}
