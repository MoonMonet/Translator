"use client";

import { useEffect, useRef, useState } from "react";
import type { Range } from "@/lib/align";
import { syncSourceWithEdit, type SyncChange, type SyncHint } from "@/lib/syncEdit";

export type SyncState =
  | { status: "idle" }
  | { status: "syncing" }
  | { status: "done"; changes: SyncChange[]; failed: number; undo: { source: string; translation: string } }
  | { status: "error"; message: string };

export interface EditSyncSnapshot {
  source: string;
  translation: string;
  sourceLang: string | null;
  targetLang: string;
  selection: Range | null;
}

export function useEditSync(opts: {
  getSnapshot: () => EditSyncSnapshot;
  write: (source: string, translation: string) => void;
  phrase: Range | null;
  getHint?: () => SyncHint | null;
  sourceText: string;
  isLocked: () => boolean;
}) {
  const [sync, setSync] = useState<SyncState>({ status: "idle" });
  const syncIdRef = useRef(0);
  const optsRef = useRef(opts);
  optsRef.current = opts;

  const applyEdit = async (newText: string) => {
    const { getSnapshot, write, phrase } = optsRef.current;
    const snap = getSnapshot();
    const oldText = snap.translation;
    if (newText === oldText) return;
    const prevSource = snap.source;

    let hint: SyncHint | null = optsRef.current.getHint?.() ?? null;
    if (!hint && snap.selection && phrase) {
      const raw = prevSource.slice(snap.selection.start, snap.selection.end);
      const lead = raw.length - raw.trimStart().length;
      const trail = raw.length - raw.trimEnd().length;
      hint = {
        source: { start: snap.selection.start + lead, end: snap.selection.end - trail },
        target: phrase,
      };
    }

    write(prevSource, newText);

    if (!snap.sourceLang) {
      setSync({ status: "error", message: "Choose the source language to update the original text" });
      return;
    }

    const id = ++syncIdRef.current;
    setSync({ status: "syncing" });
    try {
      const res = await syncSourceWithEdit({
        source: prevSource,
        oldTranslation: oldText,
        newTranslation: newText,
        sourceLang: snap.sourceLang,
        targetLang: snap.targetLang,
        hint,
      });
      if (id !== syncIdRef.current) return;

      const now = optsRef.current.getSnapshot();
      if (now.source !== prevSource || now.translation !== newText) {
        setSync({ status: "idle" });
        return;
      }
      if (res.changes.length) optsRef.current.write(res.source, newText);
      setSync({
        status: "done",
        changes: res.changes,
        failed: res.failed,
        undo: { source: prevSource, translation: oldText },
      });
    } catch (e) {
      if (id !== syncIdRef.current) return;
      setSync({ status: "error", message: e instanceof Error ? e.message : "Couldn't update the source text" });
    }
  };

  const undo = (): string | null => {
    if (sync.status !== "done") return null;
    syncIdRef.current++;
    optsRef.current.write(sync.undo.source, sync.undo.translation);
    setSync({ status: "idle" });
    return sync.undo.translation;
  };

  useEffect(() => {
    if (!optsRef.current.isLocked()) {
      syncIdRef.current++;
      setSync({ status: "idle" });
    }
  }, [opts.sourceText]);

  return { sync, applyEdit, undo };
}
