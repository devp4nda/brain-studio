"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, ArrowRight, ExternalLink, LayoutGrid, List } from "lucide-react";
import { useBrain } from "./BrainProvider";
import { writeCachedNote } from "@/lib/cache";
import { updateNoteFrontmatter } from "@/lib/frontmatter";
import { todayIsoDate } from "@/lib/vault-path";
import type { ConflictErrorPayload, NoteRecord, ProjectStatus, SearchNote } from "@/lib/types";

const STATUS_COLUMNS: Array<{ key: ProjectStatus; label: string }> = [
  { key: "idea", label: "Idea" },
  { key: "prototype", label: "Prototype" },
  { key: "active", label: "Active" },
  { key: "paused", label: "Paused" },
  { key: "archived", label: "Archived" },
];

export function ProjectBoard() {
  const {
    indexPayload,
    syncState,
    applyOptimisticNoteUpdate,
    schedulePostWriteSync,
    markSessionExpired,
    setCommandOpen,
  } = useBrain();
  const [viewMode, setViewMode] = useState<"board" | "list">("board");
  const [busyPath, setBusyPath] = useState<string | null>(null);
  const [statusOverrides, setStatusOverrides] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  const projectNotes = (indexPayload?.searchIndex.notes ?? []).filter(
    (n) => n.domain === "projects"
  );

  const effectiveStatus = (note: SearchNote): ProjectStatus => {
    const val = (statusOverrides[note.path] ?? note.status ?? "idea").toLowerCase();
    return STATUS_COLUMNS.some((c) => c.key === val)
      ? (val as ProjectStatus)
      : "idea";
  };

  const handleStatusChange = async (note: SearchNote, nextStatus: ProjectStatus) => {
    const prevStatus = effectiveStatus(note);
    if (prevStatus === nextStatus) return;

    setBusyPath(note.path);
    setFeedback(null);
    setStatusOverrides((prev) => ({ ...prev, [note.path]: nextStatus }));

    try {
      const getRes = await fetch(
        `/api/brain/note?path=${encodeURIComponent(note.path)}`,
        { cache: "no-store" }
      );
      if (!getRes.ok) {
        const err = (await getRes.json().catch(() => ({}))) as { error?: string };
        if (getRes.status === 401) {
          markSessionExpired(err.error);
        }
        throw new Error(err.error || "Could not read current note from vault.");
      }
      const currentNote = (await getRes.json()) as NoteRecord;
      const updatedContent = updateNoteFrontmatter(currentNote.content, note.path, {
        status: nextStatus,
        updated: todayIsoDate(),
      });

      const putRes = await fetch("/api/brain/note", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          path: note.path,
          content: updatedContent,
          expectedSha: currentNote.sha,
          message: `chore(projects): move ${note.id} to ${nextStatus}`,
        }),
      });

      if (putRes.status === 409) {
        const conflict = (await putRes.json()) as ConflictErrorPayload;
        throw new Error(conflict.message || "Conflict detected on GitHub.");
      }

      if (!putRes.ok) {
        const err = (await putRes.json().catch(() => ({}))) as { error?: string };
        if (putRes.status === 401) {
          markSessionExpired(err.error);
        }
        throw new Error(err.error || "Failed to update project status.");
      }

      const saved = (await putRes.json()) as NoteRecord;
      await writeCachedNote(saved);
      applyOptimisticNoteUpdate(saved);
      setStatusOverrides((prev) => {
        const copy = { ...prev };
        delete copy[note.path];
        return copy;
      });
      setFeedback({
        kind: "ok",
        text: `Updated ${note.title} -> ${nextStatus} (${saved.path}).`,
      });
      schedulePostWriteSync();
    } catch (err) {
      setStatusOverrides((prev) => ({ ...prev, [note.path]: prevStatus }));
      setFeedback({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not move project.",
      });
    } finally {
      setBusyPath(null);
    }
  };

  if (syncState === "loading" && projectNotes.length === 0) {
    return (
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3 lg:grid-cols-5">
        {STATUS_COLUMNS.map((c) => (
          <div
            key={c.key}
            className="h-64 animate-pulse rounded-xl border border-[var(--border)] bg-[var(--surface)]"
          />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[var(--fg)]">
            Project Board
          </h1>
          <p className="text-xs text-[var(--muted)]">
            Driven by YAML <code className="font-mono">status</code> in{" "}
            <code className="font-mono">projects/*.md</code>
          </p>
        </div>

        <div className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-1">
          <button
            type="button"
            onClick={() => setViewMode("board")}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium ${
              viewMode === "board"
                ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                : "text-[var(--muted)] hover:text-[var(--fg)]"
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            Board
          </button>
          <button
            type="button"
            onClick={() => setViewMode("list")}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium ${
              viewMode === "list"
                ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                : "text-[var(--muted)] hover:text-[var(--fg)]"
            }`}
          >
            <List className="h-3.5 w-3.5" />
            List
          </button>
        </div>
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

      {projectNotes.length === 0 ? (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-8 text-center">
          <h2 className="text-base font-semibold text-[var(--fg)]">No project notes yet</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Create a note inside <code className="font-mono">projects/</code> to populate this board.
          </p>
          <button
            type="button"
            onClick={() => setCommandOpen(true)}
            className="mt-4 rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-medium text-[var(--accent-fg)]"
          >
            Capture First Note
          </button>
        </div>
      ) : viewMode === "board" ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3 xl:grid-cols-5">
          {STATUS_COLUMNS.map((col, colIdx) => {
            const cards = projectNotes.filter((n) => effectiveStatus(n) === col.key);
            return (
              <section
                key={col.key}
                aria-label={`${col.label} projects`}
                className="flex flex-col rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3"
              >
                <div className="mb-3 flex items-center justify-between border-b border-[var(--border)] pb-2">
                  <span className="text-xs font-semibold uppercase tracking-wide text-[var(--fg)]">
                    {col.label}
                  </span>
                  <span className="rounded bg-[var(--surface-subtle)] px-2 py-0.5 font-mono text-xs text-[var(--muted)]">
                    {cards.length}
                  </span>
                </div>

                <div className="space-y-2.5">
                  {cards.length === 0 ? (
                    <p className="py-4 text-center text-xs text-[var(--muted)]">
                      No projects
                    </p>
                  ) : (
                    cards.map((card) => {
                      const isBusy = busyPath === card.path;
                      return (
                        <article
                          key={card.path}
                          className="space-y-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <Link
                              href={`/notes/${card.path.split("/").map(encodeURIComponent).join("/")}`}
                              className="text-sm font-semibold text-[var(--fg)] hover:text-[var(--accent)]"
                            >
                              {card.title}
                            </Link>
                            <Link
                              href={`/notes/${card.path.split("/").map(encodeURIComponent).join("/")}`}
                              aria-label={`Open ${card.title}`}
                              className="text-[var(--muted)] hover:text-[var(--fg)]"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </Link>
                          </div>

                          {card.stack.length > 0 && (
                            <div className="flex flex-wrap gap-1">
                              {card.stack.slice(0, 4).map((tech) => (
                                <span
                                  key={tech}
                                  className="rounded bg-[var(--surface-subtle)] px-1.5 py-0.5 text-[11px] text-[var(--muted)]"
                                >
                                  {tech}
                                </span>
                              ))}
                            </div>
                          )}

                          <p className="line-clamp-2 text-xs text-[var(--muted)]">
                            {card.excerpt}
                          </p>

                          <div className="flex items-center justify-between gap-2 border-t border-[var(--border)] pt-2">
                            <span className="font-mono text-[11px] text-[var(--muted)]">
                              {card.updated ?? "undated"}
                            </span>
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={colIdx === 0 || isBusy}
                                aria-label={`Move ${card.title} to ${STATUS_COLUMNS[colIdx - 1]?.label ?? "previous"}`}
                                onClick={() =>
                                  void handleStatusChange(
                                    card,
                                    STATUS_COLUMNS[colIdx - 1].key
                                  )
                                }
                                className="rounded border border-[var(--border)] bg-[var(--surface)] p-1 text-xs disabled:opacity-35"
                              >
                                <ArrowLeft className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                disabled={colIdx === STATUS_COLUMNS.length - 1 || isBusy}
                                aria-label={`Move ${card.title} to ${STATUS_COLUMNS[colIdx + 1]?.label ?? "next"}`}
                                onClick={() =>
                                  void handleStatusChange(
                                    card,
                                    STATUS_COLUMNS[colIdx + 1].key
                                  )
                                }
                                className="rounded border border-[var(--border)] bg-[var(--surface)] p-1 text-xs disabled:opacity-35"
                              >
                                <ArrowRight className="h-3 w-3" />
                              </button>
                            </div>
                          </div>
                        </article>
                      );
                    })
                  )}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)]">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="bg-[var(--surface-subtle)] text-xs uppercase text-[var(--muted)]">
              <tr>
                <th className="border-b border-[var(--border)] px-4 py-2.5">Project</th>
                <th className="border-b border-[var(--border)] px-4 py-2.5">Status</th>
                <th className="border-b border-[var(--border)] px-4 py-2.5">Stack</th>
                <th className="border-b border-[var(--border)] px-4 py-2.5">Updated</th>
              </tr>
            </thead>
            <tbody>
              {projectNotes.map((note) => {
                const status = effectiveStatus(note);
                return (
                  <tr key={note.path} className="border-b border-[var(--border)] last:border-b-0">
                    <td className="px-4 py-3 font-medium">
                      <Link
                        href={`/notes/${note.path.split("/").map(encodeURIComponent).join("/")}`}
                        className="text-[var(--fg)] hover:text-[var(--accent)]"
                      >
                        {note.title}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <select
                        aria-label={`Status for ${note.title}`}
                        value={status}
                        disabled={busyPath === note.path}
                        onChange={(e) =>
                          void handleStatusChange(note, e.target.value as ProjectStatus)
                        }
                        className="rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-xs"
                      >
                        {STATUS_COLUMNS.map((c) => (
                          <option key={c.key} value={c.key}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3 text-xs text-[var(--muted)]">
                      {note.stack.join(", ") || "-"}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-[var(--muted)]">
                      {note.updated ?? "-"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
