"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight, FolderKanban, Lightbulb, Plus, Trash2 } from "lucide-react";
import { useBrain } from "./BrainProvider";
import { NativeDialog } from "./NativeDialog";
import { deleteCachedNote, writeCachedNote } from "@/lib/cache";
import { updateNoteFrontmatter } from "@/lib/frontmatter";
import { todayIsoDate } from "@/lib/vault-path";
import type { NoteRecord, SearchNote } from "@/lib/types";

export function InboxTriage() {
  const {
    indexPayload,
    syncState,
    setCommandOpen,
    applyOptimisticNoteUpdate,
    removeOptimisticNote,
    schedulePostWriteSync,
    markSessionExpired,
  } = useBrain();
  const [busyPath, setBusyPath] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<SearchNote | null>(null);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  const inboxNotes = (indexPayload?.searchIndex.notes ?? []).filter(
    (n) => n.domain === "inbox"
  );

  const handlePromote = async (item: SearchNote, targetDomain: "ideas" | "projects") => {
    setBusyPath(item.path);
    setFeedback(null);
    try {
      const readRes = await fetch(
        `/api/brain/note?path=${encodeURIComponent(item.path)}`,
        { cache: "no-store" }
      );
      if (!readRes.ok) {
        const err = (await readRes.json().catch(() => ({}))) as { error?: string };
        if (readRes.status === 401) {
          markSessionExpired(err.error);
        }
        throw new Error(err.error || "Could not read inbox note.");
      }
      const source = (await readRes.json()) as NoteRecord;
      const targetPath = `${targetDomain}/${source.frontmatter.id}.md`;

      const promotedContent = updateNoteFrontmatter(source.content, targetPath, {
        type: targetDomain === "ideas" ? "idea" : "project",
        ...(targetDomain === "ideas" ? { stage: "seed" } : { status: "idea" }),
        updated: todayIsoDate(),
      });

      const createRes = await fetch("/api/brain/note", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          path: targetPath,
          content: promotedContent,
          message: `feat(${targetDomain}): promote ${source.frontmatter.id} from inbox`,
        }),
      });
      if (!createRes.ok) {
        const err = (await createRes.json().catch(() => ({}))) as {
          error?: string;
          message?: string;
        };
        if (createRes.status === 401) {
          markSessionExpired(err.error);
        }
        throw new Error(err.message || err.error || `Failed to create ${targetPath}`);
      }
      const created = (await createRes.json()) as NoteRecord;

      const delRes = await fetch("/api/brain/note", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          path: item.path,
          expectedSha: source.sha,
          message: `chore(inbox): remove ${item.path} after promotion`,
        }),
      });
      if (!delRes.ok) {
        const err = (await delRes.json().catch(() => ({}))) as { error?: string };
        if (delRes.status === 401) {
          markSessionExpired(err.error);
        }
        throw new Error(
          err.error || "Created target note, but failed to delete old inbox copy."
        );
      }

      await deleteCachedNote(item.path);
      await writeCachedNote(created);
      removeOptimisticNote(item.path);
      applyOptimisticNoteUpdate(created);
      setFeedback({
        kind: "ok",
        text: `Promoted "${item.title}" to ${targetPath}.`,
      });
      schedulePostWriteSync();
    } catch (err) {
      setFeedback({
        kind: "error",
        text: err instanceof Error ? err.message : "Promotion failed.",
      });
    } finally {
      setBusyPath(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    const target = confirmDelete;
    setBusyPath(target.path);
    setFeedback(null);
    try {
      const readRes = await fetch(
        `/api/brain/note?path=${encodeURIComponent(target.path)}`,
        { cache: "no-store" }
      );
      if (!readRes.ok) {
        const err = (await readRes.json().catch(() => ({}))) as { error?: string };
        if (readRes.status === 401) {
          markSessionExpired(err.error);
        }
        throw new Error(err.error || "Failed to read note SHA before deleting.");
      }
      const note = (await readRes.json()) as NoteRecord;

      const delRes = await fetch("/api/brain/note", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          path: target.path,
          expectedSha: note.sha,
          message: `chore(inbox): delete ${target.path}`,
        }),
      });
      if (!delRes.ok) {
        const err = (await delRes.json().catch(() => ({}))) as { error?: string };
        if (delRes.status === 401) {
          markSessionExpired(err.error);
        }
        throw new Error(err.error || "Delete failed.");
      }

      await deleteCachedNote(target.path);
      removeOptimisticNote(target.path);
      setConfirmDelete(null);
      setFeedback({ kind: "ok", text: `Deleted ${target.path}.` });
      schedulePostWriteSync();
    } catch (err) {
      setFeedback({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not delete note.",
      });
      setConfirmDelete(null);
    } finally {
      setBusyPath(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[var(--fg)]">
            Inbox Triage
          </h1>
          <p className="text-xs text-[var(--muted)]">
            Quick captures waiting to be promoted to <code className="font-mono">ideas/</code> or{" "}
            <code className="font-mono">projects/</code>
          </p>
        </div>

        <button
          type="button"
          onClick={() => setCommandOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-medium text-[var(--accent-fg)]"
        >
          <Plus className="h-3.5 w-3.5" />
          Capture Thought
        </button>
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-lg border px-3.5 py-2 text-xs ${
            feedback.kind === "error"
              ? "border-[var(--danger)] text-[var(--danger)]"
              : "border-[var(--domain-projects)] text-[var(--fg)]"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {syncState === "loading" && inboxNotes.length === 0 ? (
        <div className="h-48 animate-pulse rounded-xl border border-[var(--border)] bg-[var(--surface)]" />
      ) : inboxNotes.length === 0 ? (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-8 text-center">
          <h2 className="text-base font-semibold text-[var(--fg)]">Inbox is clear</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Drop rough ideas here anytime via Quick Capture (<kbd className="font-mono">Ctrl+K</kbd>).
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {inboxNotes.map((item) => {
            const isBusy = busyPath === item.path;
            return (
              <article
                key={item.path}
                className="flex flex-col justify-between gap-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:flex-row sm:items-center"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/notes/${item.path.split("/").map(encodeURIComponent).join("/")}`}
                      className="text-sm font-semibold text-[var(--fg)] hover:text-[var(--accent)]"
                    >
                      {item.title}
                    </Link>
                    <span className="font-mono text-xs text-[var(--muted)]">
                      {item.path}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--muted)]">
                    {item.excerpt || "Empty inbox draft."}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handlePromote(item, "ideas")}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs font-medium text-[var(--fg)] hover:border-[var(--accent)] disabled:opacity-45"
                  >
                    <Lightbulb className="h-3.5 w-3.5 text-[var(--domain-ideas)]" />
                    To Idea
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handlePromote(item, "projects")}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs font-medium text-[var(--fg)] hover:border-[var(--accent)] disabled:opacity-45"
                  >
                    <FolderKanban className="h-3.5 w-3.5 text-[var(--domain-projects)]" />
                    To Project
                  </button>
                  <Link
                    href={`/notes/${item.path.split("/").map(encodeURIComponent).join("/")}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs font-medium text-[var(--fg)] hover:border-[var(--accent)]"
                  >
                    Open
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </Link>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => setConfirmDelete(item)}
                    aria-label={`Delete ${item.title}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-2.5 py-1.5 text-xs font-medium text-[var(--danger)] hover:border-[var(--danger)] disabled:opacity-45"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Delete Confirmation Dialog (Safe focus on Cancel) */}
      <NativeDialog
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        title="Delete Inbox Note?"
        lightDismiss={false}
      >
        <div className="space-y-4">
          <p className="text-sm text-[var(--muted)]">
            This will remove <code className="font-mono text-[var(--fg)]">{confirmDelete?.path}</code>{" "}
            from your active repository branch (you can still recover older commits from Git history).
          </p>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={Boolean(busyPath)}
              onClick={() => void handleConfirmDelete()}
              className="rounded-lg bg-[var(--danger)] px-3.5 py-2 text-xs font-medium text-white disabled:opacity-50"
            >
              {busyPath ? "Deleting..." : "Delete"}
            </button>
            <button
              type="button"
              autoFocus
              onClick={() => setConfirmDelete(null)}
              className="rounded-lg border border-[var(--border)] px-4 py-2 text-xs font-medium text-[var(--fg)]"
            >
              Cancel
            </button>
          </div>
        </div>
      </NativeDialog>
    </div>
  );
}
