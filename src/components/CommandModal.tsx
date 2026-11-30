"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { FilePlus2, Search } from "lucide-react";
import { NativeDialog } from "./NativeDialog";
import { useBrain } from "./BrainProvider";
import { writeCachedNote } from "@/lib/cache";
import { serializeFrontmatter } from "@/lib/frontmatter";
import { slugifyNoteId, todayIsoDate } from "@/lib/vault-path";
import type { NoteRecord, VaultDomain } from "@/lib/types";

export function CommandModal() {
  const {
    commandOpen,
    setCommandOpen,
    indexPayload,
    applyOptimisticNoteUpdate,
    schedulePostWriteSync,
    markSessionExpired,
  } = useBrain();
  const router = useRouter();
  const [tab, setTab] = useState<"search" | "capture">("search");
  const [query, setQuery] = useState("");
  const [captureTitle, setCaptureTitle] = useState("");
  const [captureDomain, setCaptureDomain] = useState<Extract<VaultDomain, "inbox" | "ideas">>("inbox");
  const [captureTags, setCaptureTags] = useState("");
  const [captureBody, setCaptureBody] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const notes = useMemo(
    () => indexPayload?.searchIndex.notes ?? [],
    [indexPayload]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return notes.slice(0, 10);
    return notes
      .filter((n) => {
        const hay = `${n.title} ${n.id} ${n.path} ${n.tags.join(" ")} ${n.excerpt}`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 12);
  }, [notes, query]);

  const handleClose = () => {
    setCommandOpen(false);
    setError(null);
  };

  const handleOpenNote = (notePath: string) => {
    setCommandOpen(false);
    router.push(`/notes/${notePath.split("/").map(encodeURIComponent).join("/")}`);
  };

  const handleCapture = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = captureTitle.trim();
    if (!cleanTitle) {
      setError("Please enter a short title for your note.");
      return;
    }

    setSaving(true);
    setError(null);

    const id = slugifyNoteId(cleanTitle);
    const notePath = `${captureDomain}/${id}.md`;
    const tags = captureTags
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);

    const fm = serializeFrontmatter({
      id,
      title: cleanTitle,
      type: captureDomain === "ideas" ? "idea" : "inbox",
      ...(captureDomain === "ideas" ? { stage: "seed" } : {}),
      stack: [],
      tags,
      updated: todayIsoDate(),
    });

    const bodyText = captureBody.trim() || "Captured thought awaiting expansion.";
    const content = `${fm}\n\n# ${cleanTitle}\n\n${bodyText}\n`;

    try {
      const res = await fetch("/api/brain/note", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          path: notePath,
          content,
          message: `feat(${captureDomain}): capture ${id}`,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as NoteRecord & {
        error?: string;
        message?: string;
      };
      if (!res.ok) {
        if (res.status === 401) {
          markSessionExpired(data.error);
        }
        throw new Error(data.message || data.error || "Failed to capture note.");
      }

      await writeCachedNote(data);
      applyOptimisticNoteUpdate(data);
      schedulePostWriteSync();
      setCaptureTitle("");
      setCaptureTags("");
      setCaptureBody("");
      setTab("search");
      setCommandOpen(false);
      router.push(`/notes/${data.path.split("/").map(encodeURIComponent).join("/")}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save note.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <NativeDialog
      open={commandOpen}
      onClose={handleClose}
      title="Search or Quick Capture"
      lightDismiss={tab === "search" && !captureBody.trim() && !captureTitle.trim()}
      maxWidthClass="max-w-xl"
    >
      <div className="space-y-4">
        <div className="flex items-center gap-2 border-b border-[var(--border)] pb-3">
          <button
            type="button"
            onClick={() => {
              setTab("search");
              setError(null);
            }}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${
              tab === "search"
                ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                : "border border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--fg)]"
            }`}
          >
            <Search className="h-3.5 w-3.5" />
            Search Notes
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("capture");
              setError(null);
            }}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${
              tab === "capture"
                ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                : "border border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--fg)]"
            }`}
          >
            <FilePlus2 className="h-3.5 w-3.5" />
            Quick Capture
          </button>
        </div>

        {tab === "search" ? (
          <div className="space-y-3">
            <label className="block">
              <span className="sr-only">Search notes</span>
              <input
                type="search"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search title, tag, path, or summary..."
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none"
              />
            </label>

            {filtered.length === 0 ? (
              <p className="py-6 text-center text-sm text-[var(--muted)]">
                No matching notes found. Switch to Quick Capture to create one.
              </p>
            ) : (
              <ul className="max-h-72 space-y-1 overflow-y-auto">
                {filtered.map((item) => (
                  <li key={item.path}>
                    <button
                      type="button"
                      onClick={() => handleOpenNote(item.path)}
                      className="flex w-full items-start justify-between gap-3 rounded-lg border border-transparent px-3 py-2 text-left hover:border-[var(--border)] hover:bg-[var(--surface-subtle)]"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-[var(--fg)]">
                          {item.title}
                        </div>
                        <div className="truncate font-mono text-xs text-[var(--muted)]">
                          {item.path}
                        </div>
                      </div>
                      <span className="shrink-0 rounded bg-[var(--surface-subtle)] px-2 py-0.5 text-xs font-medium text-[var(--muted)]">
                        {item.status ?? item.stage ?? item.domain}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <form onSubmit={handleCapture} className="space-y-3">
            {error && (
              <div
                role="alert"
                className="rounded-lg border border-[var(--danger)] px-3 py-2 text-xs text-[var(--danger)]"
              >
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block space-y-1 text-xs">
                <span className="font-medium text-[var(--muted)]">Title</span>
                <input
                  type="text"
                  required
                  value={captureTitle}
                  onChange={(e) => setCaptureTitle(e.target.value)}
                  placeholder="e.g. Audio transcription helper"
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none"
                />
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-medium text-[var(--muted)]">Destination folder</span>
                <select
                  value={captureDomain}
                  onChange={(e) =>
                    setCaptureDomain(e.target.value as "inbox" | "ideas")
                  }
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none"
                >
                  <option value="inbox">inbox/ (quick triage)</option>
                  <option value="ideas">ideas/ (seed concept)</option>
                </select>
              </label>
            </div>

            <label className="block space-y-1 text-xs">
              <span className="font-medium text-[var(--muted)]">Tags (comma-separated)</span>
              <input
                type="text"
                value={captureTags}
                onChange={(e) => setCaptureTags(e.target.value)}
                placeholder="workflow, tooling"
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none"
              />
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-medium text-[var(--muted)]">Notes (Markdown &amp; [[wikilinks]])</span>
              <textarea
                rows={4}
                value={captureBody}
                onChange={(e) => setCaptureBody(e.target.value)}
                placeholder="Write your thought clearly..."
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none"
              />
            </label>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={handleClose}
                className="rounded-lg border border-[var(--border)] px-3.5 py-2 text-xs font-medium text-[var(--fg)] hover:bg-[var(--surface-subtle)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-medium text-[var(--accent-fg)] disabled:opacity-50"
              >
                {saving ? "Saving..." : "Save Note"}
              </button>
            </div>
          </form>
        )}
      </div>
    </NativeDialog>
  );
}
