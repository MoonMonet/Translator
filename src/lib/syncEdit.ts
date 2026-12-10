import { alignSentences, diffWords, findPhrase, sentencesCovering, type Range } from "@/lib/align";
import { quickTranslate } from "@/lib/quickTranslate";

export interface SyncChange {
  from: string;
  to: string;
}

export interface SyncResult {
  source: string;
  changes: SyncChange[];
  failed: number;
}

export interface SyncHint {
  source: Range;
  target: Range;
}

interface Replacement extends Range {
  text: string;
}

const overlaps = (a: Range, b: Range) => a.start < b.end && a.end > b.start;

const WORD_AFTER = /^\s+[\p{L}\p{N}][\p{L}\p{N}'’-]*/u;
const WORD_BEFORE = /[\p{L}\p{N}][\p{L}\p{N}'’-]*\s+$/u;

function withContext(text: string, r: Range, dir: "after" | "before"): Range | null {
  if (dir === "after") {
    const m = text.slice(r.end).match(WORD_AFTER);
    return m ? { start: r.start, end: r.end + m[0].length } : null;
  }
  const m = text.slice(0, r.start).match(WORD_BEFORE);
  return m ? { start: r.start - m[0].length, end: r.end } : null;
}

const wordCount = (t: string) => (t.match(/[\p{L}\p{N}]+/gu) || []).length;

function fitReplacement(replacement: string, replaced: string, editedPhrase: string): string {
  let out = replacement.trim();

  if (!/[.!?…。！？]$/.test(editedPhrase.trim())) {
    out = out.replace(/[.!?…。！？]+$/u, "");
  }

  const first = replaced.trim()[0];
  if (first && out) {
    const isUpper = first !== first.toLowerCase() && first === first.toUpperCase();
    const isLower = first !== first.toUpperCase() && first === first.toLowerCase();
    if (isUpper) out = out[0].toUpperCase() + out.slice(1);
    else if (isLower && !/^[A-Z]{2,}/.test(out)) out = out[0].toLowerCase() + out.slice(1);
  }
  return out;
}

export async function syncSourceWithEdit(params: {
  source: string;
  oldTranslation: string;
  newTranslation: string;
  sourceLang: string;
  targetLang: string;
  hint?: SyncHint | null;
}): Promise<SyncResult> {
  const { source, oldTranslation, newTranslation, sourceLang, targetLang, hint } = params;
  const hunks = diffWords(oldTranslation, newTranslation);
  if (!hunks.length) return { source, changes: [], failed: 0 };

  const results = await Promise.all(
    hunks.map(async (bare): Promise<Replacement | null> => {
      let h = bare;
      let oldPhrase = oldTranslation.slice(h.old.start, h.old.end);
      let newPhrase = newTranslation.slice(h.new.start, h.new.end);

      const scope = alignSentences(oldTranslation, source, h.old, targetLang, sourceLang);
      const oldSentence = sentencesCovering(oldTranslation, h.old, targetLang);

      let target: Range | null = null;
      if (hint && overlaps(hint.target, h.old) && h.old.start >= hint.target.start - 1 && h.old.end <= hint.target.end + 1) {
        target = hint.source;
      }

      const sentenceRewrite =
        oldSentence && oldPhrase.length >= 0.7 * (oldSentence.end - oldSentence.start);

      if (!target && !sentenceRewrite) {
        let expected: number | undefined;
        if (scope && oldSentence) {
          const rel = (bare.old.start - oldSentence.start) / Math.max(1, oldSentence.end - oldSentence.start);
          expected = scope.start + rel * (scope.end - scope.start);
        }

        const variants: { old: Range; new: Range }[] = [];
        if (wordCount(oldPhrase) <= 2) {
          for (const dir of ["after", "before"] as const) {
            const o = withContext(oldTranslation, bare.old, dir);
            const n = withContext(newTranslation, bare.new, dir);
            if (o && n &&
                oldTranslation.slice(o.start, o.end).replace(oldPhrase, "") ===
                newTranslation.slice(n.start, n.end).replace(newPhrase, "")) {
              variants.push({ old: o, new: n });
              break;
            }
          }
        }
        variants.push(bare);

        for (const v of variants) {
          const strict = v !== bare ? 0.8 : undefined;
          try {
            const back = await quickTranslate(oldTranslation.slice(v.old.start, v.old.end), targetLang, sourceLang);
            target = findPhrase(source, back.candidates, scope, expected, strict);
          } catch {
            target = null;
          }
          if (target) {
            h = v;
            oldPhrase = oldTranslation.slice(h.old.start, h.old.end);
            newPhrase = newTranslation.slice(h.new.start, h.new.end);
            break;
          }
        }
      }

      try {
        if (target) {
          const back = await quickTranslate(newPhrase, targetLang, sourceLang);
          const replaced = source.slice(target.start, target.end);
          return { ...target, text: fitReplacement(back.text, replaced, newPhrase) };
        }

        const newSentence = sentencesCovering(newTranslation, h.new, targetLang);
        if (!scope || !newSentence) return null;
        const back = await quickTranslate(
          newTranslation.slice(newSentence.start, newSentence.end),
          targetLang,
          sourceLang
        );
        return { ...scope, text: back.text.trim() };
      } catch {
        return null;
      }
    })
  );

  const ok = results.filter((r): r is Replacement => !!r).sort((a, b) => b.start - a.start);
  let out = source;
  let lastStart = Infinity;
  let lastApplied: Replacement | null = null;
  const changes: SyncChange[] = [];
  let failed = results.length - ok.length;

  for (const r of ok) {
    if (lastApplied && r.start === lastApplied.start && r.end === lastApplied.end && r.text === lastApplied.text) {
      continue;
    }
    if (r.end > lastStart) {
      failed++;
      continue;
    }
    const before = out.slice(r.start, r.end);
    if (before !== r.text) {
      out = out.slice(0, r.start) + r.text + out.slice(r.end);
      changes.unshift({ from: before, to: r.text });
    }
    lastStart = r.start;
    lastApplied = r;
  }

  return { source: out, changes, failed };
}
