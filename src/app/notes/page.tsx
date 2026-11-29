"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { useBrain } from "@/components/BrainProvider";
import type { VaultDomain } from "@/lib/types";

const DOMAIN_ORDER: VaultDomain[] = ["core", "projects", "ideas", "inbox"];

function NotesDirectoryInner() {
  const { indexPayload, syncState } = useBrain();
  const [query, setQuery] = useState("");
  const notes = useMemo(
    () => indexPayload?.searchIndex.notes ?? [],
    [indexPayload]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return notes;
    return notes.filter((n) =>
      `${n.title} ${n.path} ${n.tags.join(" ")} ${n.excerpt}`.toLowerCase().includes(q)
    );
  }, [notes, query]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[var(--fg)]">
            All Notes
          </h1>
          <p className="text-xs text-[var(--muted)]">
            {notes.length} indexed Markdown notes across 4 domains
          </p>
        </div>

        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter notes..."
          aria-label="Filter all notes"
          className="w-64 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none"
        />
      </div>

      {syncState === "loading" && notes.length === 0 ? (
        <div className="h-64 animate-pulse rounded-xl border border-[var(--border)] bg-[var(--surface)]" />
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {DOMAIN_ORDER.map((domain) => {
            const items = filtered.filter((n) => n.domain === domain);
            return (
              <section
                key={domain}
                className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3"
              >
                <div className="flex items-center justify-between border-b border-[var(--border)] pb-2">
                  <h2 className="text-sm font-semibold capitalize text-[var(--fg)]">
                    {domain}/
                  </h2>
                  <span className="font-mono text-xs text-[var(--muted)]">
                    {items.length}
                  </span>
                </div>
                {items.length === 0 ? (
                  <p className="text-xs text-[var(--muted)]">No matching notes.</p>
                ) : (
                  <ul className="space-y-2">
                    {items.map((item) => (
                      <li key={item.path}>
                        <Link
                          href={`/notes/${item.path.split("/").map(encodeURIComponent).join("/")}`}
                          className="block rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 hover:border-[var(--accent)]"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-medium text-[var(--fg)]">
                              {item.title}
                            </span>
                            <span className="rounded bg-[var(--surface-subtle)] px-2 py-0.5 text-[11px] capitalize text-[var(--muted)]">
                              {item.status ?? item.stage ?? item.type}
                            </span>
                          </div>
                          <div className="mt-1 font-mono text-[11px] text-[var(--muted)]">
                            {item.path}
                          </div>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function NotesDirectoryPage() {
  return (
    <AppShell>
      <NotesDirectoryInner />
    </AppShell>
  );
}
