"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Check, Copy, ExternalLink, RotateCcw, ZoomIn, ZoomOut } from "lucide-react";
import { useBrain } from "./BrainProvider";
import { buildContextPack } from "@/lib/context-pack";
import type { GraphNode, NoteRecord, SearchNote, VaultDomain } from "@/lib/types";

interface PositionedNode extends GraphNode {
  x: number;
  y: number;
}

const DOMAIN_META: Record<
  VaultDomain,
  { label: string; color: string; cx: number; cy: number }
> = {
  core: { label: "Core", color: "var(--domain-core)", cx: 180, cy: 130 },
  projects: { label: "Projects", color: "var(--domain-projects)", cx: 380, cy: 240 },
  ideas: { label: "Ideas", color: "var(--domain-ideas)", cx: 590, cy: 150 },
  inbox: { label: "Inbox", color: "var(--domain-inbox)", cx: 560, cy: 360 },
};

function computeLayout(
  nodes: GraphNode[],
  edges: Array<{ source: string; target: string; kind: string }>
): PositionedNode[] {
  if (nodes.length === 0) return [];
  const byDomain = new Map<VaultDomain, GraphNode[]>();
  for (const n of nodes) {
    const arr = byDomain.get(n.domain) ?? [];
    arr.push(n);
    byDomain.set(n.domain, arr);
  }

  const pos = new Map<string, { x: number; y: number }>();
  for (const [domain, list] of byDomain.entries()) {
    const anchor = DOMAIN_META[domain] ?? { cx: 380, cy: 230 };
    list.forEach((n, idx) => {
      const angle = (idx / Math.max(list.length, 1)) * Math.PI * 2;
      const radius = list.length === 1 ? 0 : 62 + (idx % 2) * 28;
      pos.set(n.id, {
        x: anchor.cx + Math.cos(angle) * radius,
        y: anchor.cy + Math.sin(angle) * radius,
      });
    });
  }

  const wikiEdges = edges.filter((e) => e.kind === "wikilink");
  // Deterministic lightweight force relaxation
  for (let iter = 0; iter < 45; iter += 1) {
    for (let i = 0; i < nodes.length; i += 1) {
      for (let j = i + 1; j < nodes.length; j += 1) {
        const a = pos.get(nodes[i].id)!;
        const b = pos.get(nodes[j].id)!;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const distSq = Math.max(dx * dx + dy * dy, 25);
        const dist = Math.sqrt(distSq);
        if (dist < 130) {
          const push = ((130 - dist) / dist) * 0.16;
          a.x -= dx * push;
          a.y -= dy * push;
          b.x += dx * push;
          b.y += dy * push;
        }
      }
    }

    for (const edge of wikiEdges) {
      const a = pos.get(edge.source);
      const b = pos.get(edge.target);
      if (!a || !b) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.max(Math.sqrt(dx * dx + dy * dy), 1);
      if (dist > 155) {
        const pull = ((dist - 155) / dist) * 0.04;
        a.x += dx * pull;
        a.y += dy * pull;
        b.x -= dx * pull;
        b.y -= dy * pull;
      }
    }

    for (const n of nodes) {
      const p = pos.get(n.id)!;
      const anchor = DOMAIN_META[n.domain] ?? { cx: 380, cy: 230 };
      p.x += (anchor.cx - p.x) * 0.03;
      p.y += (anchor.cy - p.y) * 0.03;
      p.x = Math.min(710, Math.max(70, p.x));
      p.y = Math.min(410, Math.max(55, p.y));
    }
  }

  return nodes.map((n) => {
    const p = pos.get(n.id)!;
    return { ...n, x: Math.round(p.x), y: Math.round(p.y) };
  });
}

export function KnowledgeGraph() {
  const { indexPayload, syncState } = useBrain();
  const [domainFilter, setDomainFilter] = useState<"all" | VaultDomain>("all");
  const [showTagLinks, setShowTagLinks] = useState(false);
  const [filterText, setFilterText] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const graph = indexPayload?.graphIndex;
  const searchNotes = useMemo(
    () => indexPayload?.searchIndex.notes ?? [],
    [indexPayload]
  );

  const positionedNodes = useMemo(
    () => computeLayout(graph?.nodes ?? [], graph?.edges ?? []),
    [graph]
  );

  const noteMetaMap = useMemo(
    () => new Map<string, SearchNote>(searchNotes.map((n) => [n.id, n])),
    [searchNotes]
  );

  const activeNodeId = useMemo(() => {
    if (selectedId && positionedNodes.some((n) => n.id === selectedId)) {
      return selectedId;
    }
    return positionedNodes.find((n) => n.id === "second-brain")?.id ?? positionedNodes[0]?.id ?? null;
  }, [positionedNodes, selectedId]);

  const visibleEdges = useMemo(() => {
    const all = graph?.edges ?? [];
    return showTagLinks ? all : all.filter((e) => e.kind === "wikilink");
  }, [graph, showTagLinks]);

  const activeNeighbors = useMemo(() => {
    const set = new Set<string>();
    if (!activeNodeId) return set;
    for (const e of visibleEdges) {
      if (e.source === activeNodeId) set.add(e.target);
      if (e.target === activeNodeId) set.add(e.source);
    }
    return set;
  }, [activeNodeId, visibleEdges]);

  const activeSearchNote = activeNodeId ? noteMetaMap.get(activeNodeId) ?? null : null;

  const handleCopyContextPack = async (noteMeta: SearchNote) => {
    try {
      const res = await fetch(
        `/api/brain/note?path=${encodeURIComponent(noteMeta.path)}`,
        { cache: "no-store" }
      );
      if (!res.ok) return;
      const fullNote = (await res.json()) as NoteRecord;
      const rules = noteMetaMap.get("working-rules")?.excerpt;
      const pack = buildContextPack({
        focusNote: fullNote,
        searchIndex: indexPayload?.searchIndex ?? null,
        workingRulesExcerpt: rules,
      });
      await navigator.clipboard.writeText(pack);
      setCopiedId(noteMeta.id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Ignore clipboard failures silently
    }
  };

  if (syncState === "loading" && !graph) {
    return (
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.65fr_1fr]">
        <div className="h-[480px] animate-pulse rounded-xl border border-[var(--border)] bg-[var(--surface)]" />
        <div className="h-[480px] animate-pulse rounded-xl border border-[var(--border)] bg-[var(--surface)]" />
      </div>
    );
  }

  if (!graph || graph.nodes.length === 0) {
    return (
      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-8 text-center">
        <h1 className="text-lg font-semibold text-[var(--fg)]">No notes indexed yet</h1>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Use Quick Capture (<kbd className="font-mono">Ctrl+K</kbd>) to create your first note.
        </p>
      </div>
    );
  }

  const posMap = new Map(positionedNodes.map((n) => [n.id, n]));
  const q = filterText.trim().toLowerCase();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[var(--fg)]">
            Knowledge Graph
          </h1>
          <p className="text-xs text-[var(--muted)]">
            {positionedNodes.length} notes ·{" "}
            {visibleEdges.filter((e) => e.kind === "wikilink").length} wikilinks
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap gap-1" role="group" aria-label="Filter by domain">
            {(["all", "core", "projects", "ideas", "inbox"] as const).map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={domainFilter === d}
                onClick={() => setDomainFilter(d)}
                className={`rounded-lg border px-2.5 py-1 text-xs font-medium capitalize ${
                  domainFilter === d
                    ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]"
                    : "border-[var(--border)] bg-[var(--surface)] text-[var(--fg)] hover:bg-[var(--surface-subtle)]"
                }`}
              >
                {d}
              </button>
            ))}
          </div>

          <label className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs text-[var(--fg)]">
            <input
              type="checkbox"
              checked={showTagLinks}
              onChange={(e) => setShowTagLinks(e.target.checked)}
              className="accent-[var(--accent)]"
            />
            Tag links
          </label>

          <input
            type="search"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Highlight node..."
            aria-label="Highlight graph node"
            className="w-40 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.65fr_1fr]">
        {/* Graph Canvas */}
        <div className="relative overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted)]">
            <div className="flex flex-wrap items-center gap-3">
              {(Object.keys(DOMAIN_META) as VaultDomain[]).map((d) => (
                <span key={d} className="inline-flex items-center gap-1.5">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: DOMAIN_META[d].color }}
                  />
                  {DOMAIN_META[d].label}
                </span>
              ))}
            </div>
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                aria-label="Zoom out"
                onClick={() => setZoom((z) => Math.max(0.7, Number((z - 0.15).toFixed(2))))}
                className="rounded border border-[var(--border)] p-1 hover:bg-[var(--surface-subtle)]"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label="Reset zoom"
                onClick={() => setZoom(1)}
                className="rounded border border-[var(--border)] p-1 hover:bg-[var(--surface-subtle)]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label="Zoom in"
                onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.15).toFixed(2))))}
                className="rounded border border-[var(--border)] p-1 hover:bg-[var(--surface-subtle)]"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <svg
            viewBox="0 0 780 460"
            className="h-[430px] w-full select-none rounded-lg bg-[var(--bg)]"
            role="img"
            aria-label="Knowledge graph of vault notes"
          >
            <g transform={`translate(${390 * (1 - zoom)} ${230 * (1 - zoom)}) scale(${zoom})`}>
              {visibleEdges.map((edge, idx) => {
                const a = posMap.get(edge.source);
                const b = posMap.get(edge.target);
                if (!a || !b) return null;
                const touchesActive =
                  edge.source === activeNodeId || edge.target === activeNodeId;
                const domainMatch =
                  domainFilter === "all" ||
                  a.domain === domainFilter ||
                  b.domain === domainFilter;
                const opacity = !domainMatch
                  ? 0.08
                  : touchesActive
                    ? 0.9
                    : edge.kind === "sharedTag"
                      ? 0.22
                      : 0.36;

                return (
                  <line
                    key={`${edge.kind}-${edge.source}-${edge.target}-${idx}`}
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    stroke={touchesActive ? "var(--accent)" : "var(--border)"}
                    strokeDasharray={edge.kind === "sharedTag" ? "4 4" : undefined}
                    strokeWidth={touchesActive ? 2.2 : 1.25}
                    opacity={opacity}
                  />
                );
              })}

              {positionedNodes.map((node) => {
                const selected = node.id === activeNodeId;
                const neighbor = activeNeighbors.has(node.id);
                const domainMatch = domainFilter === "all" || node.domain === domainFilter;
                const textMatch =
                  !q ||
                  node.title.toLowerCase().includes(q) ||
                  node.id.toLowerCase().includes(q) ||
                  node.tags.some((t) => t.toLowerCase().includes(q));

                const visible = domainMatch && textMatch;
                const opacity = !visible && !selected ? 0.2 : selected || neighbor ? 1 : 0.85;
                const radius = selected ? 13 : 9 + Math.min(node.linkCount, 8) * 0.4;
                const color = DOMAIN_META[node.domain]?.color ?? "var(--accent)";

                return (
                  <g
                    key={node.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`${node.title} (${node.path})`}
                    opacity={opacity}
                    onClick={() => setSelectedId(node.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setSelectedId(node.id);
                      }
                    }}
                    className="cursor-pointer focus:outline-none"
                  >
                    <circle
                      cx={node.x}
                      cy={node.y}
                      r={radius}
                      fill={color}
                      stroke={selected ? "var(--fg)" : "var(--surface)"}
                      strokeWidth={selected ? 3 : 1.75}
                    />
                    <text
                      x={node.x}
                      y={node.y + radius + 14}
                      textAnchor="middle"
                      fontSize="12"
                      fontWeight={selected ? "700" : "500"}
                      fill="var(--fg)"
                    >
                      {node.title.length > 24 ? `${node.title.slice(0, 22)}...` : node.title}
                    </text>
                  </g>
                );
              })}
            </g>
          </svg>
        </div>

        {/* Selected Node Inspector */}
        <div className="flex flex-col justify-between rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
          {activeSearchNote ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="rounded bg-[var(--surface-subtle)] px-2 py-0.5 font-mono text-xs text-[var(--muted)]">
                  {activeSearchNote.path}
                </span>
                <span className="rounded-full border border-[var(--border)] px-2.5 py-0.5 text-xs font-medium capitalize text-[var(--fg)]">
                  {activeSearchNote.status ?? activeSearchNote.stage ?? activeSearchNote.domain}
                </span>
              </div>

              <div>
                <h2 className="text-lg font-bold text-[var(--fg)]">
                  {activeSearchNote.title}
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-[var(--muted)]">
                  {activeSearchNote.excerpt || "No summary excerpt yet."}
                </p>
              </div>

              {activeSearchNote.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {activeSearchNote.tags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-md bg-[var(--surface-subtle)] px-2 py-0.5 text-xs text-[var(--muted)]"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
              )}

              <div className="space-y-2 border-t border-[var(--border)] pt-3 text-xs">
                <div className="font-semibold text-[var(--muted)]">
                  Connected Notes ({activeSearchNote.links.length + activeSearchNote.backlinks.length})
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {Array.from(
                    new Set([...activeSearchNote.links, ...activeSearchNote.backlinks])
                  ).map((id) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setSelectedId(id)}
                      className="rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 font-mono text-xs text-[var(--accent)] hover:border-[var(--accent)]"
                    >
                      [[{id}]]
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <p className="text-sm text-[var(--muted)]">Select a node to inspect details.</p>
          )}

          {activeSearchNote && (
            <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-4">
              <Link
                href={`/notes/${activeSearchNote.path.split("/").map(encodeURIComponent).join("/")}`}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-medium text-[var(--accent-fg)]"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Open Note
              </Link>
              <button
                type="button"
                onClick={() => void handleCopyContextPack(activeSearchNote)}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs font-medium text-[var(--fg)] hover:border-[var(--accent)]"
              >
                {copiedId === activeSearchNote.id ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[var(--domain-projects)]" />
                    Copied Pack
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Context Pack
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
