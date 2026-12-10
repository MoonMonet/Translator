export interface Range {
  start: number;
  end: number;
}

const segmenterCache = new Map<string, Intl.Segmenter | null>();

function getSegmenter(lang: string): Intl.Segmenter | null {
  const key = lang || "und";
  if (!segmenterCache.has(key)) {
    let seg: Intl.Segmenter | null = null;
    try {
      if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
        seg = new Intl.Segmenter(lang && lang !== "auto" ? lang : undefined, {
          granularity: "sentence",
        });
      }
    } catch {
      seg = null;
    }
    segmenterCache.set(key, seg);
  }
  return segmenterCache.get(key) ?? null;
}

export function splitSentences(text: string, lang = ""): Range[] {
  const raw: Range[] = [];
  const seg = getSegmenter(lang);

  if (seg) {
    for (const s of seg.segment(text)) {
      raw.push({ start: s.index, end: s.index + s.segment.length });
    }
  } else {
    const re = /[^.!?…。！？\n]+(?:[.!?…。！？]+|\n+|$)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      if (m[0].length === 0) {
        re.lastIndex++;
        continue;
      }
      raw.push({ start: m.index, end: m.index + m[0].length });
    }
  }

  const out: Range[] = [];
  for (const r of raw) {
    let pos = r.start;
    const piece = text.slice(r.start, r.end);
    for (const line of piece.split(/(\n+)/)) {
      const lineStart = pos;
      pos += line.length;
      if (!line.trim()) continue;
      const lead = line.length - line.trimStart().length;
      const trail = line.length - line.trimEnd().length;
      out.push({ start: lineStart + lead, end: pos - trail });
    }
  }
  return out;
}

function sentenceIndexAt(sentences: Range[], pos: number): number {
  for (let i = 0; i < sentences.length; i++) {
    if (pos < sentences[i].end) return i;
  }
  return sentences.length - 1;
}

export function alignSentences(
  source: string,
  target: string,
  selection: Range,
  sourceLang = "",
  targetLang = ""
): Range | null {
  const src = splitSentences(source, sourceLang);
  const tgt = splitSentences(target, targetLang);
  if (!src.length || !tgt.length) return null;

  const first = sentenceIndexAt(src, selection.start);
  const last = sentenceIndexAt(src, Math.max(selection.start, selection.end - 1));

  let from: number;
  let to: number;
  if (src.length === tgt.length) {
    from = first;
    to = last;
  } else {
    const ratio = (i: number) => (src[i].start + src[i].end) / 2 / source.length;
    from = sentenceIndexAt(tgt, Math.floor(ratio(first) * target.length));
    to = sentenceIndexAt(tgt, Math.floor(ratio(last) * target.length));
  }

  return { start: tgt[Math.min(from, to)].start, end: tgt[Math.max(from, to)].end };
}

interface Word {
  norm: string;
  start: number;
  end: number;
}

function words(text: string, offset = 0): Word[] {
  const out: Word[] = [];
  const re = /[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    out.push({
      norm: m[0].toLowerCase().replace(/ё/g, "е"),
      start: offset + m.index,
      end: offset + m.index + m[0].length,
    });
  }
  return out;
}

function wordSim(a: string, b: string): number {
  if (a === b) return 1;
  const min = Math.min(a.length, b.length);
  if (min < 3) return 0;
  let p = 0;
  while (p < min && a[p] === b[p]) p++;
  if (p >= 3 && p >= Math.ceil(min * 0.6)) return 0.85;
  return 0;
}

const STOP = new Set([
  "a", "an", "the", "of", "to", "in", "on", "and", "or", "is", "are",
  "и", "в", "во", "на", "с", "со", "к", "по", "о", "а", "но", "не", "из", "у", "за", "от", "для",
  "der", "die", "das", "und", "le", "la", "les", "de", "el", "y", "e", "il", "un", "una",
]);

interface Match extends Range {
  score: number;
}

function bestWindow(cand: Word[], hay: Word[], expected?: number, span = 1): Match | null {
  const key = cand.filter((w) => !STOP.has(w.norm));
  const needles = key.length ? key : cand;
  const n = needles.length;
  if (!n || !hay.length) return null;

  let best: Match | null = null;
  const maxLen = Math.min(hay.length, cand.length + 3);

  for (let i = 0; i < hay.length; i++) {
    if (!needles.some((c) => wordSim(c.norm, hay[i].norm) > 0)) continue;
    for (let len = 1; len <= maxLen && i + len <= hay.length; len++) {
      const last = hay[i + len - 1];
      if (!needles.some((c) => wordSim(c.norm, last.norm) > 0)) continue;

      const win = hay.slice(i, i + len);
      let total = 0;
      for (const c of needles) {
        let s = 0;
        for (const w of win) s = Math.max(s, wordSim(c.norm, w.norm));
        total += s;
      }
      let score = total / n - 0.04 * Math.max(0, len - cand.length);
      if (expected !== undefined) {
        score -= (0.1 * Math.abs(win[0].start - expected)) / Math.max(1, span);
      }
      if (!best || score > best.score) {
        best = { start: win[0].start, end: last.end, score };
      }
    }
  }
  return best;
}

export function findPhrase(
  target: string,
  candidates: string[],
  scope: Range | null,
  expected?: number,
  minScore?: number
): Range | null {
  const tries: (Range & { min: number })[] = [];
  if (scope) tries.push({ ...scope, min: 0.4 });
  tries.push({ start: 0, end: target.length, min: 0.6 });

  for (const r of tries) {
    const hay = words(target.slice(r.start, r.end), r.start);
    let best: Match | null = null;
    for (const c of candidates) {
      const m = bestWindow(words(c), hay, expected, r.end - r.start);
      if (m && (!best || m.score > best.score)) best = m;
    }
    const min = minScore ?? r.min - (expected !== undefined ? 0.1 : 0);
    if (best && best.score >= min) {
      return { start: best.start, end: best.end };
    }
  }
  return null;
}

export interface Hunk {
  old: Range;
  new: Range;
}

export function diffWords(oldText: string, newText: string): Hunk[] {
  const a = words(oldText);
  const b = words(newText);
  const n = a.length;
  const m = b.length;
  if (n * m > 4_000_000) return [{ old: { start: 0, end: oldText.length }, new: { start: 0, end: newText.length } }];

  const dp: Uint16Array[] = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = a[i].norm === b[j].norm ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const hunks: Hunk[] = [];
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a[i].norm === b[j].norm) {
      i++;
      j++;
      continue;
    }
    let i1 = i;
    let j1 = j;
    while (i1 < n || j1 < m) {
      if (i1 < n && j1 < m && a[i1].norm === b[j1].norm) break;
      if (j1 >= m || (i1 < n && dp[i1 + 1][j1] >= dp[i1][j1 + 1])) i1++;
      else j1++;
    }
    let i0 = i;
    let j0 = j;
    if (i0 === i1 || j0 === j1) {
      if (i0 > 0 && j0 > 0) {
        i0--;
        j0--;
      } else if (i1 < n && j1 < m) {
        i1++;
        j1++;
      }
    }
    if (i0 < i1 && j0 < j1) {
      hunks.push({
        old: { start: a[i0].start, end: a[i1 - 1].end },
        new: { start: b[j0].start, end: b[j1 - 1].end },
      });
    }
    i = Math.max(i, i1);
    j = Math.max(j, j1);
  }
  return hunks;
}

export function sentencesCovering(text: string, r: Range, lang = ""): Range | null {
  const s = splitSentences(text, lang);
  const hit = s.filter((x) => x.start < Math.max(r.end, r.start + 1) && x.end > r.start);
  if (!hit.length) return null;
  return { start: hit[0].start, end: hit[hit.length - 1].end };
}

export function wordAt(text: string, pos: number): Range | null {
  const isWord = (ch: string | undefined) => !!ch && /[\p{L}\p{N}'’-]/u.test(ch);
  let start = pos;
  let end = pos;
  if (!isWord(text[pos]) && isWord(text[pos - 1])) {
    start = end = pos - 1;
  }
  if (!isWord(text[start])) return null;
  while (start > 0 && isWord(text[start - 1])) start--;
  while (end < text.length && isWord(text[end])) end++;
  while (start < end && /['’-]/.test(text[start])) start++;
  while (end > start && /['’-]/.test(text[end - 1])) end--;
  return end > start ? { start, end } : null;
}
