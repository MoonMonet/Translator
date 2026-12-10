"use client";

import { useEffect, useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { downloadThesaurus, lookupSynonyms, type ThesaurusResult } from "@/lib/thesaurus";
import { LANGUAGES } from "@/store/translatorStore";

const MAX_TERMS = 24;

export default function SynonymsSection({
  word,
  lang,
  onPick,
  compact = false,
}: {
  word: string;
  lang: string;
  onPick: (term: string) => void;
  compact?: boolean;
}) {
  const [result, setResult] = useState<ThesaurusResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    lookupSynonyms(word, lang)
      .then((r) => !cancelled && setResult(r))
      .catch((e) => !cancelled && setError(typeof e === "string" ? e : e?.message || "Lookup failed"))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [word, lang, reload]);

  const langName = LANGUAGES.find((l) => l.code === lang)?.name ?? lang;

  const handleDownload = async () => {
    setDownloading(true);
    setError(null);
    try {
      await downloadThesaurus(lang);
      setReload((n) => n + 1);
    } catch (e) {
      setError(typeof e === "string" ? e : (e as Error)?.message || "Download failed");
    } finally {
      setDownloading(false);
    }
  };

  const label = (
    <div className="text-[11px] font-medium opacity-80 mb-1.5" style={{ color: "var(--md-on-surface-variant)" }}>
      Synonyms
      {result?.status === "ok" && result.lemma && (
        <span className="opacity-70 font-normal"> · for “{result.lemma}”</span>
      )}
    </div>
  );

  if (loading) {
    return (
      <div>
        {label}
        <div className="flex flex-col gap-1.5 py-1">
          <div className="skeleton h-5 w-full rounded-md" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div>
        {label}
        <div className="text-xs text-error leading-snug">{error}</div>
      </div>
    );
  }

  if (!result || result.status === "unsupported") {
    return (
      <div>
        {label}
        <div className="text-xs opacity-70 italic text-[var(--md-on-surface-variant)]">
          No open thesaurus for {langName} yet
        </div>
      </div>
    );
  }

  if (result.status === "not_installed") {
    return (
      <div>
        {label}
        <button
          type="button"
          onClick={handleDownload}
          disabled={downloading}
          className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[var(--md-surface-container-highest)] hover:bg-[var(--md-primary-container)] hover:text-[var(--md-on-primary-container)] transition-all cursor-pointer disabled:opacity-60"
          title="Open-source thesaurus from the LibreOffice project, works offline after download"
        >
          {downloading ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
          {downloading
            ? "Downloading…"
            : `Download ${langName} thesaurus${result.size_mb ? ` (~${result.size_mb} MB)` : ""}`}
        </button>
      </div>
    );
  }

  if (result.status === "not_found") {
    return (
      <div>
        {label}
        <div className="text-xs opacity-70 italic text-[var(--md-on-surface-variant)]">No synonyms found</div>
      </div>
    );
  }

  let shown = 0;
  return (
    <div>
      {label}
      <div className={`flex flex-col gap-2 overflow-y-auto ${compact ? "max-h-28" : "max-h-40"}`}>
        {result.groups.map((g, gi) => {
          if (shown >= MAX_TERMS) return null;
          const terms = g.terms.slice(0, MAX_TERMS - shown);
          shown += terms.length;
          return (
            <div key={gi}>
              {g.pos && (
                <div className="text-[10px] uppercase tracking-wider opacity-60 mb-1" style={{ color: "var(--md-on-surface-variant)" }}>
                  {g.pos}
                </div>
              )}
              <div className="flex flex-wrap gap-1.5">
                {terms.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => onPick(t)}
                    className="px-2.5 py-1 rounded-lg text-xs font-medium bg-[var(--md-surface-container-highest)] hover:bg-[var(--md-primary-container)] hover:text-[var(--md-on-primary-container)] transition-all cursor-pointer"
                    title={`Use "${t}"`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
