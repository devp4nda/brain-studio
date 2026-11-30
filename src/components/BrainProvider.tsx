"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  readCachedIndex,
  writeCachedIndex,
} from "@/lib/cache";
import type {
  NoteRecord,
  SessionInfo,
  VaultIndexPayload,
} from "@/lib/types";

export type SyncState = "loading" | "synced" | "syncing" | "offline-cache" | "error";

const FOCUS_CHECK_COOLDOWN_MS = 20_000;
const POST_WRITE_DELAYS_MS = [15_000, 30_000] as const;

interface BrainContextValue {
  session: SessionInfo | null;
  sessionLoading: boolean;
  sessionExpired: boolean;
  indexPayload: VaultIndexPayload | null;
  syncState: SyncState;
  syncError: string | null;
  commandOpen: boolean;
  setCommandOpen: (open: boolean) => void;
  refreshIndex: () => Promise<void>;
  markSessionExpired: (message?: string) => void;
  schedulePostWriteSync: () => void;
  applyOptimisticNoteUpdate: (note: NoteRecord) => void;
  removeOptimisticNote: (notePath: string) => void;
  logout: () => Promise<void>;
}

const BrainContext = createContext<BrainContextValue | null>(null);

export function BrainProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [sessionLoading, setSessionLoading] = useState(true);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [indexPayload, setIndexPayload] = useState<VaultIndexPayload | null>(null);
  const [syncState, setSyncState] = useState<SyncState>("loading");
  const [syncError, setSyncError] = useState<string | null>(null);
  const [commandOpen, setCommandOpen] = useState(false);

  const indexPayloadRef = useRef<VaultIndexPayload | null>(null);
  const sessionRef = useRef<SessionInfo | null>(null);
  const syncStateRef = useRef<SyncState>("loading");
  const sessionExpiredRef = useRef(false);
  const lastFocusCheckRef = useRef(0);
  const postWriteTimersRef = useRef<number[]>([]);

  useEffect(() => {
    indexPayloadRef.current = indexPayload;
    sessionRef.current = session;
    syncStateRef.current = syncState;
    sessionExpiredRef.current = sessionExpired;
  }, [indexPayload, session, syncState, sessionExpired]);

  const clearPostWriteTimers = useCallback(() => {
    for (const id of postWriteTimersRef.current) {
      window.clearTimeout(id);
    }
    postWriteTimersRef.current = [];
  }, []);

  useEffect(() => {
    return () => {
      clearPostWriteTimers();
    };
  }, [clearPostWriteTimers]);

  const handleAuthExpired = useCallback(
    (message?: string) => {
      clearPostWriteTimers();
      const msg = message || "GitHub session expired. Please sign in again.";
      sessionExpiredRef.current = true;
      setSessionExpired(true);
      setSyncError(msg);
      syncStateRef.current = "error";
      setSyncState("error");
      if (indexPayloadRef.current === null) {
        setSession((prev) =>
          prev ? { ...prev, authenticated: false } : prev
        );
      }
    },
    [clearPostWriteTimers]
  );

  const loadRemoteIndex = useCallback(async () => {
    clearPostWriteTimers();
    lastFocusCheckRef.current = Date.now();
    const nextLoadingState =
      syncStateRef.current === "loading" ? "loading" : "syncing";
    syncStateRef.current = nextLoadingState;
    setSyncState(nextLoadingState);
    setSyncError(null);
    try {
      const res = await fetch("/api/brain/index", { cache: "no-store" });
      if (res.status === 401) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        handleAuthExpired(err.error);
        return;
      }
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || `Index fetch failed (${res.status})`);
      }
      const fresh = (await res.json()) as VaultIndexPayload;
      sessionExpiredRef.current = false;
      setSessionExpired(false);
      indexPayloadRef.current = fresh;
      setIndexPayload(fresh);
      syncStateRef.current = "synced";
      setSyncState("synced");
      await writeCachedIndex(fresh);
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : "Sync failed.");
      const fallbackState = indexPayloadRef.current ? "offline-cache" : "error";
      syncStateRef.current = fallbackState;
      setSyncState(fallbackState);
    }
  }, [clearPostWriteTimers, handleAuthExpired]);

  const checkHeadAndSync = useCallback(async () => {
    if (!sessionRef.current?.authenticated) return;
    if (sessionExpiredRef.current) return;
    if (syncStateRef.current === "syncing") return;

    try {
      const res = await fetch("/api/brain/index?headOnly=1", {
        cache: "no-store",
      });
      if (res.status === 401) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        handleAuthExpired(err.error);
        return;
      }
      if (!res.ok) return;
      const data = (await res.json()) as { headSha?: string };
      if (
        data.headSha &&
        data.headSha !== indexPayloadRef.current?.headSha
      ) {
        await loadRemoteIndex();
      }
    } catch {
      // Transient network check failures should not clobber current UI state.
    }
  }, [handleAuthExpired, loadRemoteIndex]);

  const schedulePostWriteSync = useCallback(() => {
    clearPostWriteTimers();
    const mode = indexPayloadRef.current?.mode ?? sessionRef.current?.mode;
    if (mode === "local-preview") {
      void loadRemoteIndex();
      return;
    }
    postWriteTimersRef.current = POST_WRITE_DELAYS_MS.map((delay) =>
      window.setTimeout(() => {
        void checkHeadAndSync();
      }, delay)
    );
  }, [checkHeadAndSync, clearPostWriteTimers, loadRemoteIndex]);

  useEffect(() => {
    const onFocusOrVisibility = () => {
      if (document.visibilityState !== "visible") return;
      const now = Date.now();
      if (now - lastFocusCheckRef.current < FOCUS_CHECK_COOLDOWN_MS) return;
      lastFocusCheckRef.current = now;
      void checkHeadAndSync();
    };

    document.addEventListener("visibilitychange", onFocusOrVisibility);
    window.addEventListener("focus", onFocusOrVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onFocusOrVisibility);
      window.removeEventListener("focus", onFocusOrVisibility);
    };
  }, [checkHeadAndSync]);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const cached = await readCachedIndex();
        if (active && cached?.payload) {
          indexPayloadRef.current = cached.payload;
          setIndexPayload(cached.payload);
          syncStateRef.current = "offline-cache";
          setSyncState("offline-cache");
        }

        const meRes = await fetch("/api/auth/me", { cache: "no-store" });
        const me = (await meRes.json()) as SessionInfo;
        if (!active) return;
        sessionRef.current = me;
        setSession(me);
        setSessionLoading(false);

        if (me.authenticated) {
          await loadRemoteIndex();
        } else {
          syncStateRef.current = "synced";
          setSyncState("synced");
        }
      } catch {
        if (!active) return;
        setSessionLoading(false);
        syncStateRef.current = "error";
        setSyncState("error");
      }
    }
    init();
    return () => {
      active = false;
    };
  }, [loadRemoteIndex]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const applyOptimisticNoteUpdate = useCallback((note: NoteRecord) => {
    setIndexPayload((prev) => {
      if (!prev) return prev;
      const fm = note.frontmatter;
      const domain = note.path.split("/")[0] as "core" | "projects" | "ideas" | "inbox";
      const existingIdx = prev.searchIndex.notes.findIndex(
        (n) => n.path === note.path
      );
      const updatedSearchNote = {
        id: fm.id,
        path: note.path,
        domain,
        title: fm.title,
        type: fm.type,
        ...(fm.status ? { status: fm.status } : {}),
        ...(fm.stage ? { stage: fm.stage } : {}),
        ...(fm.repo ? { repo: fm.repo } : {}),
        stack: fm.stack,
        tags: fm.tags,
        ...(fm.updated ? { updated: fm.updated } : {}),
        excerpt:
          existingIdx >= 0
            ? prev.searchIndex.notes[existingIdx].excerpt
            : note.body.slice(0, 160).trim(),
        headings:
          existingIdx >= 0 ? prev.searchIndex.notes[existingIdx].headings : [],
        links: note.wikilinks,
        backlinks:
          existingIdx >= 0 ? prev.searchIndex.notes[existingIdx].backlinks : [],
      };

      const nextNotes =
        existingIdx >= 0
          ? prev.searchIndex.notes.map((n, i) =>
              i === existingIdx ? updatedSearchNote : n
            )
          : [...prev.searchIndex.notes, updatedSearchNote];

      const nextGraphNodes =
        existingIdx >= 0
          ? prev.graphIndex.nodes.map((node) =>
              node.path === note.path
                ? {
                    ...node,
                    id: fm.id,
                    title: fm.title,
                    status: fm.status ?? fm.stage ?? domain,
                    tags: fm.tags,
                  }
                : node
            )
          : [
              ...prev.graphIndex.nodes,
              {
                id: fm.id,
                path: note.path,
                domain,
                title: fm.title,
                status: fm.status ?? fm.stage ?? domain,
                tags: fm.tags,
                linkCount: note.wikilinks.length,
              },
            ];

      const nextPayload: VaultIndexPayload = {
        ...prev,
        searchIndex: { ...prev.searchIndex, notes: nextNotes },
        graphIndex: { ...prev.graphIndex, nodes: nextGraphNodes },
      };
      void writeCachedIndex(nextPayload);
      return nextPayload;
    });
  }, []);

  const removeOptimisticNote = useCallback((notePath: string) => {
    setIndexPayload((prev) => {
      if (!prev) return prev;
      const target = prev.searchIndex.notes.find((n) => n.path === notePath);
      const nextPayload: VaultIndexPayload = {
        ...prev,
        searchIndex: {
          ...prev.searchIndex,
          notes: prev.searchIndex.notes.filter((n) => n.path !== notePath),
        },
        graphIndex: {
          ...prev.graphIndex,
          nodes: prev.graphIndex.nodes.filter((n) => n.path !== notePath),
          edges: target
            ? prev.graphIndex.edges.filter(
                (e) => e.source !== target.id && e.target !== target.id
              )
            : prev.graphIndex.edges,
        },
      };
      void writeCachedIndex(nextPayload);
      return nextPayload;
    });
  }, []);

  const logout = useCallback(async () => {
    clearPostWriteTimers();
    await fetch("/api/auth/logout", { method: "POST" });
    sessionExpiredRef.current = false;
    setSessionExpired(false);
    setSyncError(null);
    setSession((prev) => (prev ? { ...prev, authenticated: false } : null));
    indexPayloadRef.current = null;
    setIndexPayload(null);
  }, [clearPostWriteTimers]);

  return (
    <BrainContext.Provider
      value={{
        session,
        sessionLoading,
        sessionExpired,
        indexPayload,
        syncState,
        syncError,
        commandOpen,
        setCommandOpen,
        refreshIndex: loadRemoteIndex,
        markSessionExpired: handleAuthExpired,
        schedulePostWriteSync,
        applyOptimisticNoteUpdate,
        removeOptimisticNote,
        logout,
      }}
    >
      {children}
    </BrainContext.Provider>
  );
}

export function useBrain() {
  const ctx = useContext(BrainContext);
  if (!ctx) {
    throw new Error("useBrain must be used inside BrainProvider.");
  }
  return ctx;
}
