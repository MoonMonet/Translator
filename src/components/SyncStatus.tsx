"use client";

import { Loader2, Undo2 } from "lucide-react";
import type { SyncState } from "@/hooks/useEditSync";

const short = (t: string, n: number) => (t.length > n ? t.slice(0, n - 1) + "…" : t);

export default function SyncStatus({
  sync,
  onUndo,
  compact = false,
}: {
  sync: SyncState;
  onUndo: () => void;
  compact?: boolean;
}) {
  const n = compact ? 18 : 28;
  const size = compact ? 12 : 14;

  if (sync.status === "syncing") {
    return (
      <span className="flex items-center gap-1.5 min-w-0">
        <Loader2 size={size} className="animate-spin shrink-0" />
        <span className="truncate">Updating source…</span>
      </span>
    );
  }

  if (sync.status === "done") {
    const first = sync.changes[0];
    return (
      <span className="flex items-center gap-2 min-w-0">
        <span className="truncate">
          {first
            ? `Source: “${short(first.from, n)}” → “${short(first.to, n)}”` +
              (sync.changes.length > 1 ? ` +${sync.changes.length - 1}` : "")
            : "Couldn't find this place in the source"}
          {first && sync.failed > 0 ? ` (${sync.failed} not matched)` : ""}
        </span>
        {first && (
          <button
            onClick={onUndo}
            className="flex items-center gap-1 shrink-0 underline text-primary hover:opacity-80"
            title="Restore the previous source and translation"
          >
            <Undo2 size={size - 1} /> Undo
          </button>
        )}
      </span>
    );
  }

  if (sync.status === "error") {
    return <span className="text-error truncate block">{sync.message}</span>;
  }

  return null;
}
