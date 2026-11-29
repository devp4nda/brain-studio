"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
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

interface BrainContextValue {
  session: SessionInfo | null;
  sessionLoading: boolean;
  indexPayload: VaultIndexPayload | null;
  syncState: SyncState;
  syncError: string | null;
  commandOpen: boolean;
  setCommandOpen: (open: boolean) => void;
  refreshIndex: () => Promise<void>;
  applyOptimisticNoteUpdate: (note: NoteRecord) => void;
  removeOptimisticNote: (notePath: string) => void;
  logout: () => Promise<void>;
}

const BrainContext = createContext<BrainContextValue | null>(null);

export function BrainProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [sessionLoading, setSessionLoading] = useState(true);
  const [indexPayload, setIndexPayload] = useState<VaultIndexPayload | null>(null);
  const [syncState, setSyncState] = useState<SyncState>("loading");
  const [syncError, setSyncError] = useState<string | null>(null);
  const [commandOpen, setCommandOpen] = useState(false);

  const loadRemoteIndex = useCallback(async () => {
    setSyncState((prev) => (prev === "loading" ? "loading" : "syncing"));
    setSyncError(null);
    try {
      const res = await fetch("/api/brain/index", { cache: "no-store" });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || `Index fetch failed (${res.status})`);
      }
      const fresh = (await res.json()) as VaultIndexPayload;
      setIndexPayload(fresh);
      setSyncState("synced");
      await writeCachedIndex(fresh);
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : "Sync failed.");
      setSyncState((prev) => (prev === "synced" || prev === "offline-cache" ? "offline-cache" : "error"));
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const cached = await readCachedIndex();
        if (active && cached?.payload) {
          setIndexPayload(cached.payload);
          setSyncState("offline-cache");
        }

        const meRes = await fetch("/api/auth/me", { cache: "no-store" });
        const me = (await meRes.json()) as SessionInfo;
        if (!active) return;
        setSession(me);
        setSessionLoading(false);

        if (me.authenticated) {
          await loadRemoteIndex();
        } else {
          setSyncState("synced");
        }
      } catch {
        if (!active) return;
        setSessionLoading(false);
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
    await fetch("/api/auth/logout", { method: "POST" });
    setSession((prev) => (prev ? { ...prev, authenticated: false } : null));
    setIndexPayload(null);
  }, []);

  return (
    <BrainContext.Provider
      value={{
        session,
        sessionLoading,
        indexPayload,
        syncState,
        syncError,
        commandOpen,
        setCommandOpen,
        refreshIndex: loadRemoteIndex,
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
