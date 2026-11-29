"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Check, Copy, Eye, FileEdit, GitCommit, Columns2 } from "lucide-react";
import { useBrain } from "./BrainProvider";
import { MarkdownView } from "./MarkdownView";
import { NativeDialog } from "./NativeDialog";
import { readCachedNote, writeCachedNote } from "@/lib/cache";
import { buildContextPack } from "@/lib/context-pack";
import { parseNoteMarkdown, updateNoteFrontmatter } from "@/lib/frontmatter";
import { todayIsoDate } from "@/lib/vault-path";
import type { ConflictErrorPayload, NoteRecord } from "@/lib/types";

interface NoteEditorProps {
  notePath: string;
}

export function NoteEditor({ notePath }: NoteEditorProps) {
  const { indexPayload, applyOptimisticNoteUpdate, refreshIndex } = useBrain();
  const [note, setNote] = useState<NoteRecord | null>(null);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [mode, setMode] = useState<"read" | "split" | "edit">("read");
  const [copiedPack, setCopiedPack] = useState(false);
  const [copiedDraft, setCopiedDraft] = useState(false);
  const [commitOpen, setCommitOpen] = useState(false);
  const [commitMessage, setCommitMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<ConflictErrorPayload | null>(null);

  const notesList = useMemo(
    () => indexPayload?.searchIndex.notes ?? [],
    [indexPayload]
  );

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setLoadError(null);
      setConflict(null);

      const cached = await readCachedNote(notePath);
      if (active && cached?.note) {
        setNote(cached.note);
        setDraft(cached.note.content);
        setLoading(false);
      }

      try {
        const res = await fetch(
          `/api/brain/note?path=${encodeURIComponent(notePath)}`,
          { cache: "no-store" }
        );
        if (!res.ok) {
          const err = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(err.error || `Failed to load ${notePath}`);
        }
        const remote = (await res.json()) as NoteRecord;
        if (!active) return;
        setNote(remote);
        setDraft(remote.content);
        setLoading(false);
        await writeCachedNote(remote);
      } catch (err) {
        if (!active) return;
        if (!cached?.note) {
          setLoadError(err instanceof Error ? err.message : "Could not load note.");
          setLoading(false);
        }
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [notePath]);

  const parsedPreview = useMemo(
    () => parseNoteMarkdown(draft || note?.content || "", notePath),
    [draft, note?.content, notePath]
  );

  const isDirty = Boolean(note && draft !== note.content);

  const indexEntry = useMemo(
    () => notesList.find((n) => n.path === notePath),
    [notesList, notePath]
  );

  const backlinks = useMemo(() => {
    const ids = indexEntry?.backlinks ?? [];
    return ids
      .map((id) => notesList.find((n) => n.id === id))
      .filter((n): n is NonNullable<typeof n> => Boolean(n));
  }, [indexEntry, notesList]);

  const handleOpenCommit = () => {
    if (!note) return;
    setCommitMessage(`chore(${notePath.split("/")[0]}): update ${note.frontmatter.id}`);
    setSaveError(null);
    setCommitOpen(true);
  };

  const handleCommit = async (overrideSha?: string) => {
    if (!note) return;
    setSaving(true);
    setSaveError(null);

    const updatedContent = updateNoteFrontmatter(draft, notePath, {
      updated: todayIsoDate(),
    });

    try {
      const res = await fetch("/api/brain/note", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          path: notePath,
          content: updatedContent,
          expectedSha: overrideSha ?? note.sha,
          message:
            commitMessage.trim() ||
            `chore(${notePath.split("/")[0]}): update ${note.frontmatter.id}`,
        }),
      });

      if (res.status === 409) {
        const conflictData = (await res.json()) as ConflictErrorPayload;
        setConflict(conflictData);
        setCommitOpen(false);
        return;
      }

      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || "Failed to commit note.");
      }

      const saved = (await res.json()) as NoteRecord;
      setNote(saved);
      setDraft(saved.content);
      setConflict(null);
      setCommitOpen(false);
      await writeCachedNote(saved);
      applyOptimisticNoteUpdate(saved);
      void refreshIndex();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Commit failed.");
    } finally {
      setSaving(false);
    }
  };

  const handleCopyContextPack = async () => {
    if (!note) return;
    const rules = notesList.find((n) => n.id === "working-rules")?.excerpt;
    const pack = buildContextPack({
      focusNote: {
        ...note,
        content: draft,
        frontmatter: parsedPreview.frontmatter,
        body: parsedPreview.body,
        wikilinks: parsedPreview.wikilinks,
      },
      searchIndex: indexPayload?.searchIndex ?? null,
      workingRulesExcerpt: rules,
    });
    await navigator.clipboard.writeText(pack);
    setCopiedPack(true);
    setTimeout(() => setCopiedPack(false), 1800);
  };

  if (loading && !note) {
    return (
      <div className="space-y-4">
        <div className="h-12 animate-pulse rounded-xl border border-[var(--border)] bg-[var(--surface)]" />
        <div className="h-96 animate-pulse rounded-xl border border-[var(--border)] bg-[var(--surface)]" />
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="rounded-xl border border-[var(--danger)] bg-[var(--surface)] p-6 space-y-3">
        <h1 className="text-base font-semibold text-[var(--danger)]">Unable to open note</h1>
        <p className="text-sm text-[var(--muted)]">{loadError}</p>
        <Link
          href="/graph"
          className="inline-flex rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs font-medium text-[var(--fg)]"
        >
          Back to Knowledge Graph
        </Link>
      </div>
    );
  }

  if (!note) return null;

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs text-[var(--muted)]">{notePath}</span>
            <span className="rounded bg-[var(--surface-subtle)] px-2 py-0.5 text-xs font-medium capitalize text-[var(--fg)]">
              {parsedPreview.frontmatter.status ??
                parsedPreview.frontmatter.stage ??
                parsedPreview.frontmatter.type}
            </span>
            {isDirty && (
              <span className="rounded bg-[var(--domain-ideas)]/15 px-2 py-0.5 text-xs font-medium text-[var(--domain-ideas)]">
                Unsaved edits
              </span>
            )}
          </div>
          <h1 className="truncate text-lg font-bold text-[var(--fg)]">
            {parsedPreview.frontmatter.title}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--bg)] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setMode("read")}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium ${
                mode === "read"
                  ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                  : "text-[var(--muted)]"
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              Read
            </button>
            <button
              type="button"
              onClick={() => setMode("split")}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium ${
                mode === "split"
                  ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                  : "text-[var(--muted)]"
              }`}
            >
              <Columns2 className="h-3.5 w-3.5" />
              Split
            </button>
            <button
              type="button"
              onClick={() => setMode("edit")}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium ${
                mode === "edit"
                  ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                  : "text-[var(--muted)]"
              }`}
            >
              <FileEdit className="h-3.5 w-3.5" />
              Edit
            </button>
          </div>

          <button
            type="button"
            onClick={() => void handleCopyContextPack()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-xs font-medium text-[var(--fg)] hover:border-[var(--accent)]"
          >
            {copiedPack ? (
              <>
                <Check className="h-3.5 w-3.5 text-[var(--domain-projects)]" />
                Copied Pack
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copy Context Pack
              </>
            )}
          </button>

          <button
            type="button"
            disabled={!isDirty || saving}
            onClick={handleOpenCommit}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-1.5 text-xs font-medium text-[var(--accent-fg)] disabled:opacity-45"
          >
            <GitCommit className="h-3.5 w-3.5" />
            Commit
          </button>
        </div>
      </div>

      {/* 409 Conflict Recovery Banner */}
      {conflict && (
        <div
          role="alert"
          className="space-y-3 rounded-xl border border-[var(--danger)] bg-[var(--surface)] p-4"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--danger)]" />
            <div className="space-y-1 text-xs">
              <div className="font-semibold text-[var(--danger)]">
                Sync Conflict (409) — Your draft was preserved
              </div>
              <p className="text-[var(--muted)]">{conflict.message}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(draft);
                setCopiedDraft(true);
                setTimeout(() => setCopiedDraft(false), 1800);
              }}
              className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-xs font-medium text-[var(--fg)]"
            >
              {copiedDraft ? "Copied draft" : "Copy my draft"}
            </button>
            <button
              type="button"
              onClick={() => {
                const reloaded: NoteRecord = {
                  ...note,
                  sha: conflict.remoteSha,
                  content: conflict.remoteContent,
                  ...parseNoteMarkdown(conflict.remoteContent, notePath),
                };
                setNote(reloaded);
                setDraft(conflict.remoteContent);
                setConflict(null);
                void writeCachedNote(reloaded);
              }}
              className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-xs font-medium text-[var(--fg)]"
            >
              Reload latest from GitHub
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleCommit(conflict.remoteSha)}
              className="rounded-lg bg-[var(--danger)] px-3 py-1.5 text-xs font-medium text-white"
            >
              Overwrite remote with my draft
            </button>
          </div>
        </div>
      )}

      {/* Main Content + Backlinks */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_280px]">
        <div
          className={`grid gap-4 ${
            mode === "split" ? "grid-cols-1 lg:grid-cols-2" : "grid-cols-1"
          }`}
        >
          {(mode === "edit" || mode === "split") && (
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
              <label className="block space-y-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                  Markdown + YAML Frontmatter
                </span>
                <textarea
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  rows={22}
                  spellCheck={false}
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 font-mono text-xs leading-relaxed text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none"
                />
              </label>
            </div>
          )}

          {(mode === "read" || mode === "split") && (
            <article className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6">
              <MarkdownView markdown={parsedPreview.body} notes={notesList} />
            </article>
          )}
        </div>

        {/* Metadata & Backlinks Rail */}
        <aside className="space-y-4">
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3 text-xs">
            <div className="font-semibold uppercase tracking-wide text-[var(--muted)]">
              Note Metadata
            </div>
            <dl className="space-y-2">
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--muted)]">ID</dt>
                <dd className="font-mono text-[var(--fg)]">{parsedPreview.frontmatter.id}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--muted)]">Updated</dt>
                <dd className="font-mono text-[var(--fg)]">
                  {parsedPreview.frontmatter.updated ?? "-"}
                </dd>
              </div>
              {parsedPreview.frontmatter.repo && (
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--muted)]">Repo</dt>
                  <dd className="font-mono text-[var(--fg)]">
                    {parsedPreview.frontmatter.repo}
                  </dd>
                </div>
              )}
            </dl>

            {parsedPreview.frontmatter.tags.length > 0 && (
              <div className="flex flex-wrap gap-1 pt-1">
                {parsedPreview.frontmatter.tags.map((t) => (
                  <span
                    key={t}
                    className="rounded bg-[var(--surface-subtle)] px-2 py-0.5 text-[11px] text-[var(--muted)]"
                  >
                    #{t}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-2.5 text-xs">
            <div className="font-semibold uppercase tracking-wide text-[var(--muted)]">
              Backlinks ({backlinks.length})
            </div>
            {backlinks.length === 0 ? (
              <p className="text-[var(--muted)]">No other notes link here yet.</p>
            ) : (
              <ul className="space-y-1.5">
                {backlinks.map((b) => (
                  <li key={b.path}>
                    <Link
                      href={`/notes/${b.path.split("/").map(encodeURIComponent).join("/")}`}
                      className="block rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2 hover:border-[var(--accent)]"
                    >
                      <div className="font-medium text-[var(--fg)]">{b.title}</div>
                      <div className="font-mono text-[11px] text-[var(--muted)]">
                        {b.path}
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </div>

      {/* Commit Changes Dialog */}
      <NativeDialog
        open={commitOpen}
        onClose={() => setCommitOpen(false)}
        title="Commit Note Update"
        lightDismiss={!saving}
      >
        <div className="space-y-4">
          {saveError && (
            <div
              role="alert"
              className="rounded-lg border border-[var(--danger)] px-3 py-2 text-xs text-[var(--danger)]"
            >
              {saveError}
            </div>
          )}

          <p className="text-xs text-[var(--muted)]">
            Target file: <code className="font-mono text-[var(--fg)]">{notePath}</code>
          </p>

          <label className="block space-y-1.5 text-xs">
            <span className="font-medium text-[var(--muted)]">Commit message</span>
            <input
              type="text"
              autoFocus
              value={commitMessage}
              onChange={(e) => setCommitMessage(e.target.value)}
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none"
            />
          </label>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setCommitOpen(false)}
              className="rounded-lg border border-[var(--border)] px-3.5 py-2 text-xs font-medium text-[var(--fg)]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleCommit()}
              className="rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-medium text-[var(--accent-fg)] disabled:opacity-50"
            >
              {saving ? "Committing..." : "Confirm & Commit"}
            </button>
          </div>
        </div>
      </NativeDialog>
    </div>
  );
}
