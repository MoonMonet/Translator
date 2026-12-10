"use client";

import type { Range } from "@/lib/align";

export interface TextMark {
  range: Range | null;
  className: string;
}

export default function HighlightedText({ text, marks }: { text: string; marks: TextMark[] }) {
  const active = marks.filter(
    (m): m is { range: Range; className: string } =>
      !!m.range && m.range.end > m.range.start && m.range.start < text.length
  );
  if (!active.length) return <>{text}</>;

  const points = new Set<number>([0, text.length]);
  for (const m of active) {
    points.add(Math.max(0, m.range.start));
    points.add(Math.min(text.length, m.range.end));
  }
  const sorted = Array.from(points).sort((a, b) => a - b);

  const parts: React.ReactNode[] = [];
  for (let i = 0; i < sorted.length - 1; i++) {
    const s = sorted[i];
    const e = sorted[i + 1];
    if (e <= s) continue;
    const piece = text.slice(s, e);
    let cls = "";
    for (const m of active) {
      if (s >= m.range.start && e <= m.range.end) cls = m.className;
    }
    if (cls && !piece.trim() && piece.includes("\n")) cls = "";
    parts.push(
      cls ? (
        <span key={s} className={cls}>
          {piece}
        </span>
      ) : (
        piece
      )
    );
  }
  return <>{parts}</>;
}
