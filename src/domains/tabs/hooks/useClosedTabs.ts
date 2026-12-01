import { useCallback, useEffect, useRef, useState } from "react";
import type { Tab } from "@generated/types";
import { closedTabKey, parseClosedTabs, rememberClosedTab, toClosedTab, type ClosedTab } from "../lib/recentlyClosedTabs";

export function useClosedTabs(read: () => Promise<string | null>, save: (json: string) => Promise<void>) {
  const [entries, setEntries] = useState<ClosedTab[] | null>(null);
  const [storageError, setStorageError] = useState(false);
  const current = useRef<ClosedTab[] | null>(null);
  const queue = useRef(Promise.resolve());
  const load = useCallback(async () => {
    if (current.current) return current.current;
    const loaded = parseClosedTabs(await read());
    current.current = loaded;
    setEntries(loaded);
    setStorageError(false);
    return loaded;
  }, [read]);
  const enqueue = useCallback(<T>(job: () => Promise<T>) => {
    const next = queue.current.then(job);
    queue.current = next.then(() => undefined, () => undefined);
    return next;
  }, []);
  useEffect(() => {
    void enqueue(async () => {
      try { await load(); }
      catch { setStorageError(true); }
    });
  }, [enqueue, load]);

  async function store(next: ClosedTab[]) {
    current.current = next;
    setEntries(next);
    try {
      await save(JSON.stringify(next));
      setStorageError(false);
      return true;
    } catch {
      setStorageError(true);
      return false;
    }
  }
  return {
    entries,
    storageError,
    remember(tab: Tab | undefined, closed: Promise<unknown>) {
      const entry = toClosedTab(tab);
      if (!entry) return closed;
      const confirmed = closed.then(() => ({ ok: true } as const), (error: unknown) => ({ ok: false, error } as const));
      return enqueue(async () => {
        const result = await confirmed;
        if (!result.ok) throw result.error;
        let loaded: ClosedTab[];
        try { loaded = await load(); }
        catch { setStorageError(true); return; }
        await store(rememberClosedTab(loaded, entry));
      });
    },
    reopen(key: string | null, open: (entry: ClosedTab) => Promise<unknown>) {
      return enqueue(async () => {
        let loaded: ClosedTab[];
        try { loaded = await load(); }
        catch { setStorageError(true); return; }
        const entry = key === null ? loaded[0] : loaded.find((row) => closedTabKey(row) === key);
        if (!entry) return;
        await open(entry);
        await store(loaded.filter((row) => row !== entry));
      });
    },
    clear: () => enqueue(() => store([])),
  };
}
