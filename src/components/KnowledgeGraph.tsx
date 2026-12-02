"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  ExternalLink,
  GitBranch,
  Inbox,
  KanbanSquare,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useBrain } from "./BrainProvider";
import { CopyButton } from "./CopyButton";
import { buildContextPack } from "@/lib/context-pack";
import {
  computeGraph3DLayout,
  computeOrbitAnglesForNode,
  findHitNode,
  projectPoint3D,
  toRgba,
  type Camera3D,
  type Node3D,
  type ProjectedNode,
} from "@/lib/graph-3d";
import type { NoteRecord, SearchNote, VaultDomain } from "@/lib/types";

const DOMAIN_META: Record<
  VaultDomain,
  { label: string; cssVar: string; fallback: string }
> = {
  core: { label: "Core", cssVar: "--domain-core", fallback: "#2563eb" },
  projects: {
    label: "Projects",
    cssVar: "--domain-projects",
    fallback: "#059669",
  },
  ideas: { label: "Ideas", cssVar: "--domain-ideas", fallback: "#d97706" },
  inbox: { label: "Inbox", cssVar: "--domain-inbox", fallback: "#7c3aed" },
};

interface PaletteColors {
  bg: string;
  surface: string;
  surfaceSubtle: string;
  border: string;
  fg: string;
  muted: string;
  accent: string;
  domains: Record<VaultDomain, string>;
}

function readThemePalette(): PaletteColors {
  const isDark =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches;

  const defaults: PaletteColors = isDark
    ? {
        bg: "#0e1116",
        surface: "#161b22",
        surfaceSubtle: "#1f2630",
        border: "#2c3543",
        fg: "#edf1f7",
        muted: "#98a2b3",
        accent: "#60a5fa",
        domains: {
          core: "#60a5fa",
          projects: "#34d399",
          ideas: "#fbbf24",
          inbox: "#c084fc",
        },
      }
    : {
        bg: "#f7f6f2",
        surface: "#ffffff",
        surfaceSubtle: "#efede7",
        border: "#dedad0",
        fg: "#181a1f",
        muted: "#5c6270",
        accent: "#1d4ed8",
        domains: {
          core: "#2563eb",
          projects: "#059669",
          ideas: "#d97706",
          inbox: "#7c3aed",
        },
      };

  if (typeof window === "undefined") {
    return defaults;
  }

  const styles = getComputedStyle(document.documentElement);
  const suffix = isDark ? "dark" : "light";
  const val = (baseName: string, fallback: string) => {
    const raw = styles.getPropertyValue(`--${baseName}-${suffix}`).trim();
    if (!raw || raw.includes("light-dark(") || raw.includes("var(")) {
      return fallback;
    }
    return raw;
  };

  return {
    bg: val("bg", defaults.bg),
    surface: val("surface", defaults.surface),
    surfaceSubtle: val("surface-subtle", defaults.surfaceSubtle),
    border: val("border", defaults.border),
    fg: val("fg", defaults.fg),
    muted: val("muted", defaults.muted),
    accent: val("accent", defaults.accent),
    domains: {
      core: val("domain-core", defaults.domains.core),
      projects: val("domain-projects", defaults.domains.projects),
      ideas: val("domain-ideas", defaults.domains.ideas),
      inbox: val("domain-inbox", defaults.domains.inbox),
    },
  };
}

export function KnowledgeGraph() {
  const {
    indexPayload,
    syncState,
    sessionExpired,
    setCommandOpen,
    refreshIndex,
    markSessionExpired,
  } = useBrain();

  const [domainFilter, setDomainFilter] = useState<"all" | VaultDomain>("all");
  const [showTagLinks, setShowTagLinks] = useState(false);
  const [filterText, setFilterText] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [autoOrbit, setAutoOrbit] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  useEffect(() => {
    if (reducedMotion) {
      document.documentElement.dataset.reducedMotion = "true";
    } else {
      delete document.documentElement.dataset.reducedMotion;
    }
    return () => {
      delete document.documentElement.dataset.reducedMotion;
    };
  }, [reducedMotion]);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const projectedRef = useRef<ProjectedNode[]>([]);

  const cameraRef = useRef<Camera3D>({
    yaw: 0.45,
    pitch: 0.24,
    distance: 540,
    targetX: 0,
    targetY: 0,
    targetZ: 0,
  });
  const targetCameraRef = useRef<Camera3D>({
    yaw: 0.45,
    pitch: 0.24,
    distance: 540,
    targetX: 0,
    targetY: 0,
    targetZ: 0,
  });
  const velocityRef = useRef({ vyaw: 0, vpitch: 0 });
  const dragRef = useRef({
    active: false,
    moved: false,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
  });

  const graph = indexPayload?.graphIndex;
  const searchNotes = useMemo(
    () => indexPayload?.searchIndex.notes ?? [],
    [indexPayload]
  );
  const inboxCount = useMemo(
    () => searchNotes.filter((n) => n.domain === "inbox").length,
    [searchNotes]
  );

  const nodes3D = useMemo(
    () => computeGraph3DLayout(graph?.nodes ?? [], graph?.edges ?? []),
    [graph]
  );
  const node3DMap = useMemo(
    () => new Map<string, Node3D>(nodes3D.map((n) => [n.id, n])),
    [nodes3D]
  );
  const noteMetaMap = useMemo(
    () => new Map<string, SearchNote>(searchNotes.map((n) => [n.id, n])),
    [searchNotes]
  );

  const visibleEdges = useMemo(() => {
    const all = graph?.edges ?? [];
    return showTagLinks ? all : all.filter((e) => e.kind === "wikilink");
  }, [graph, showTagLinks]);

  const activeNodeId =
    selectedId && node3DMap.has(selectedId) ? selectedId : null;
  const activeSearchNote = activeNodeId
    ? (noteMetaMap.get(activeNodeId) ?? null)
    : null;

  const focusNodeIn3D = useCallback(
    (id: string) => {
      const target = node3DMap.get(id);
      if (!target) return;
      setSelectedId(id);
      setInspectorOpen(true);
      const { yaw, pitch } = computeOrbitAnglesForNode(target);
      targetCameraRef.current = {
        yaw,
        pitch,
        distance: 410,
        targetX: 0,
        targetY: 0,
        targetZ: 0,
      };
      velocityRef.current = { vyaw: 0, vpitch: 0 };
    },
    [node3DMap]
  );

  const handleResetView = useCallback(() => {
    setSelectedId(null);
    setInspectorOpen(false);
    targetCameraRef.current = {
      yaw: 0.45,
      pitch: 0.24,
      distance: 540,
      targetX: 0,
      targetY: 0,
      targetZ: 0,
    };
    velocityRef.current = { vyaw: 0, vpitch: 0 };
  }, []);

  const handleToggleReducedMotion = useCallback(() => {
    const next = !reducedMotion;
    setReducedMotion(next);
    setAutoOrbit(!next);
    if (next) {
      velocityRef.current = { vyaw: 0, vpitch: 0 };
    }
  }, [reducedMotion]);

  const stepNode = useCallback(
    (delta: number) => {
      if (nodes3D.length === 0) return;
      const curIdx = activeNodeId
        ? nodes3D.findIndex((n) => n.id === activeNodeId)
        : -1;
      const nextIdx =
        curIdx === -1
          ? delta > 0
            ? 0
            : nodes3D.length - 1
          : (curIdx + delta + nodes3D.length) % nodes3D.length;
      focusNodeIn3D(nodes3D[nextIdx].id);
    },
    [activeNodeId, focusNodeIn3D, nodes3D]
  );

  // Esc closes inspector drawer when open
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && inspectorOpen) {
        setInspectorOpen(false);
        setSelectedId(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [inspectorOpen]);

  // Keep latest reactive state in ref for 60fps canvas animation loop
  const renderStateRef = useRef({
    nodes3D,
    visibleEdges,
    domainFilter,
    filterText,
    activeNodeId,
    hoveredId,
    autoOrbit,
    reducedMotion,
  });

  useEffect(() => {
    renderStateRef.current = {
      nodes3D,
      visibleEdges,
      domainFilter,
      filterText,
      activeNodeId,
      hoveredId,
      autoOrbit,
      reducedMotion,
    };
  }, [
    nodes3D,
    visibleEdges,
    domainFilter,
    filterText,
    activeNodeId,
    hoveredId,
    autoOrbit,
    reducedMotion,
  ]);

  // Non-passive wheel listener for smooth zoom without page scrolling
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const nextDist = targetCameraRef.current.distance + e.deltaY * 0.45;
      targetCameraRef.current.distance = Math.min(940, Math.max(220, nextDist));
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", onWheel);
  }, []);

  // Main 3D Canvas loop + ResizeObserver + OS color-scheme listener
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let palette = readThemePalette();
    const colorSchemeQuery = window.matchMedia("(prefers-color-scheme: dark)");
    const onColorSchemeChange = () => {
      palette = readThemePalette();
    };
    colorSchemeQuery.addEventListener("change", onColorSchemeChange);

    let width = container.clientWidth;
    let height = container.clientHeight;
    const syncSize = () => {
      width = container.clientWidth;
      height = container.clientHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    syncSize();
    const ro = new ResizeObserver(syncSize);
    ro.observe(container);

    let rafId = 0;
    let lastTime = performance.now();
    let isDocHidden = document.hidden;
    let isContentSkipped = false;

    const scheduleFrame = () => {
      if (!rafId && !isDocHidden && !isContentSkipped) {
        lastTime = performance.now();
        rafId = requestAnimationFrame(draw);
      }
    };

    const stopFrame = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const onVisibilityChange = () => {
      isDocHidden = document.hidden;
      if (isDocHidden) stopFrame();
      else scheduleFrame();
    };

    const onContentVisibility = (event: Event & { skipped?: boolean }) => {
      isContentSkipped = Boolean(event.skipped);
      if (isContentSkipped) stopFrame();
      else scheduleFrame();
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    container.addEventListener("contentvisibilityautostatechange", onContentVisibility);

    const draw = (now: number) => {
      rafId = 0;
      if (isDocHidden || isContentSkipped) return;
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const state = renderStateRef.current;
      const cam = cameraRef.current;
      const target = targetCameraRef.current;

      // Ambient 3D orbit when enabled, not dragging, and not pinned on a node
      if (
        state.autoOrbit &&
        !dragRef.current.active &&
        !state.activeNodeId
      ) {
        target.yaw += dt * 0.14;
      }

      // Smooth angular inertia after releasing drag
      if (!dragRef.current.active) {
        if (state.reducedMotion) {
          velocityRef.current.vyaw = 0;
          velocityRef.current.vpitch = 0;
        } else if (
          Math.abs(velocityRef.current.vyaw) > 0.0001 ||
          Math.abs(velocityRef.current.vpitch) > 0.0001
        ) {
          target.yaw += velocityRef.current.vyaw;
          target.pitch = Math.max(
            -1.15,
            Math.min(1.15, target.pitch + velocityRef.current.vpitch)
          );
          velocityRef.current.vyaw *= 0.91;
          velocityRef.current.vpitch *= 0.91;
        }
      }

      // Shortest-angle yaw interpolation
      const yawDiff =
        Math.atan2(Math.sin(target.yaw - cam.yaw), Math.cos(target.yaw - cam.yaw));
      const lerp = 0.12;
      cam.yaw += yawDiff * lerp;
      cam.pitch += (target.pitch - cam.pitch) * lerp;
      cam.distance += (target.distance - cam.distance) * lerp;
      cam.targetX += (target.targetX - cam.targetX) * lerp;
      cam.targetY += (target.targetY - cam.targetY) * lerp;
      cam.targetZ += (target.targetZ - cam.targetZ) * lerp;

      if (width < 2 || height < 2) {
        scheduleFrame();
        return;
      }

      ctx.clearRect(0, 0, width, height);

      // Subtle atmospheric backdrop gradient
      const bgGlow = ctx.createRadialGradient(
        width / 2,
        height / 2,
        30,
        width / 2,
        height / 2,
        Math.max(width, height) * 0.65
      );
      bgGlow.addColorStop(0, toRgba(palette.accent, 0.08));
      bgGlow.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = bgGlow;
      ctx.fillRect(0, 0, width, height);

      // Draw faint 3D spherical coordinate rings so rotation feels unmistakably spatial
      const ringRadius = 215;
      ctx.save();
      ctx.strokeStyle = toRgba(palette.border, 0.42, "#475569");
      ctx.lineWidth = 1;
      for (const tilt of [0, Math.PI / 2]) {
        ctx.beginPath();
        for (let step = 0; step <= 48; step += 1) {
          const theta = (step / 48) * Math.PI * 2;
          const pt =
            tilt === 0
              ? {
                  x: Math.cos(theta) * ringRadius,
                  y: 0,
                  z: Math.sin(theta) * ringRadius,
                }
              : {
                  x: Math.cos(theta) * ringRadius,
                  y: Math.sin(theta) * ringRadius,
                  z: 0,
                };
          const pr = projectPoint3D(pt, cam, width, height);
          if (step === 0) ctx.moveTo(pr.sx, pr.sy);
          else ctx.lineTo(pr.sx, pr.sy);
        }
        ctx.stroke();
      }
      ctx.restore();

      const focusId = state.hoveredId ?? state.activeNodeId;
      const focusNeighbors = new Set<string>();
      if (focusId) {
        for (const e of state.visibleEdges) {
          if (e.source === focusId) focusNeighbors.add(e.target);
          if (e.target === focusId) focusNeighbors.add(e.source);
        }
      }

      const q = state.filterText.trim().toLowerCase();
      const projectedList: ProjectedNode[] = state.nodes3D.map((node) => {
        const p = projectPoint3D(node, cam, width, height);
        return {
          node,
          sx: p.sx,
          sy: p.sy,
          depth: p.depth,
          scale: p.scale,
          radius: Math.max(4.5, node.baseRadius * p.scale),
        };
      });
      projectedRef.current = projectedList;
      const projMap = new Map(projectedList.map((p) => [p.node.id, p]));

      // Draw 3D curved edges
      const elapsedSec = now / 1000;
      state.visibleEdges.forEach((edge, idx) => {
        const pa = projMap.get(edge.source);
        const pb = projMap.get(edge.target);
        if (!pa || !pb) return;

        const domainMatch =
          state.domainFilter === "all" ||
          pa.node.domain === state.domainFilter ||
          pb.node.domain === state.domainFilter;

        const touchesFocus =
          Boolean(focusId) &&
          (edge.source === focusId || edge.target === focusId);

        let alpha = 0.28;
        if (!domainMatch) alpha = 0.05;
        else if (focusId) alpha = touchesFocus ? 0.85 : 0.08;
        else if (edge.kind === "sharedTag") alpha = 0.16;

        // Gentle curve perpendicular to the edge screen vector
        const mx = (pa.sx + pb.sx) / 2;
        const my = (pa.sy + pb.sy) / 2;
        const dx = pb.sx - pa.sx;
        const dy = pb.sy - pa.sy;
        const ctrlX = mx - dy * 0.08;
        const ctrlY = my + dx * 0.08;

        ctx.save();
        ctx.beginPath();
        if (edge.kind === "sharedTag") ctx.setLineDash([4, 4]);
        ctx.moveTo(pa.sx, pa.sy);
        ctx.quadraticCurveTo(ctrlX, ctrlY, pb.sx, pb.sy);
        ctx.strokeStyle = toRgba(
          touchesFocus ? palette.accent : palette.muted,
          alpha
        );
        ctx.lineWidth = touchesFocus ? 2.1 : 1.1;
        ctx.stroke();

        // Animated light pulse traveling along connected wikilink edges
        if (
          !state.reducedMotion &&
          edge.kind === "wikilink" &&
          domainMatch &&
          (touchesFocus || (!focusId && idx % 2 === 0))
        ) {
          const speed = touchesFocus ? 0.55 : 0.25;
          const t = (elapsedSec * speed + idx * 0.17) % 1;
          const omt = 1 - t;
          const px = omt * omt * pa.sx + 2 * omt * t * ctrlX + t * t * pb.sx;
          const py = omt * omt * pa.sy + 2 * omt * t * ctrlY + t * t * pb.sy;
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.arc(px, py, touchesFocus ? 3.1 : 2.1, 0, Math.PI * 2);
          ctx.fillStyle = toRgba(
            touchesFocus ? palette.accent : palette.fg,
            touchesFocus ? 0.95 : 0.55
          );
          ctx.fill();
        }
        ctx.restore();
      });

      // Draw 3D spheres sorted back-to-front (highest depth first)
      const backToFront = projectedList.toSorted((a, b) => b.depth - a.depth);
      const labelCandidates: Array<{
        item: ProjectedNode;
        priority: number;
        alpha: number;
      }> = [];

      for (const item of backToFront) {
        const { node, sx, sy, radius, scale } = item;
        const isSelected = node.id === state.activeNodeId;
        const isHovered = node.id === state.hoveredId;
        const isNeighbor = focusNeighbors.has(node.id);
        const domainMatch =
          state.domainFilter === "all" || node.domain === state.domainFilter;
        const textMatch =
          !q ||
          node.title.toLowerCase().includes(q) ||
          node.id.toLowerCase().includes(q) ||
          node.tags.some((t) => t.toLowerCase().includes(q));

        const visible = domainMatch && textMatch;
        const depthFade = Math.max(0.45, Math.min(1, 0.4 + scale * 0.52));
        let nodeAlpha = depthFade;
        if (!visible && !isSelected && !isHovered) nodeAlpha = 0.14;
        else if (focusId && !isSelected && !isHovered && !isNeighbor) nodeAlpha = 0.22;
        else if (isSelected || isHovered || isNeighbor) nodeAlpha = 1;

        const baseColor = palette.domains[node.domain] ?? palette.accent;

        ctx.save();
        ctx.globalAlpha = nodeAlpha;

        // Ambient glow behind highlighted nodes
        if (isSelected || isHovered) {
          const pulse = state.reducedMotion
            ? 1
            : 1 + Math.sin(elapsedSec * 3.5) * 0.09;
          const halo = ctx.createRadialGradient(
            sx,
            sy,
            radius * 0.4,
            sx,
            sy,
            radius * 2.4 * pulse
          );
          halo.addColorStop(0, toRgba(baseColor, 0.42));
          halo.addColorStop(1, "rgba(0, 0, 0, 0)");
          ctx.fillStyle = halo;
          ctx.beginPath();
          ctx.arc(sx, sy, radius * 2.4 * pulse, 0, Math.PI * 2);
          ctx.fill();
        }

        // 3D shaded sphere gradient
        const sphereGrad = ctx.createRadialGradient(
          sx - radius * 0.32,
          sy - radius * 0.32,
          radius * 0.1,
          sx,
          sy,
          radius
        );
        sphereGrad.addColorStop(0, "#ffffff");
        sphereGrad.addColorStop(0.28, toRgba(baseColor, 1));
        sphereGrad.addColorStop(1, toRgba(baseColor, 0.72));

        ctx.beginPath();
        ctx.arc(sx, sy, radius, 0, Math.PI * 2);
        ctx.fillStyle = sphereGrad;
        ctx.fill();

        // Crisp rim border
        ctx.lineWidth = isSelected ? 2.4 : isHovered ? 2 : 1.2;
        ctx.strokeStyle =
          isSelected || isHovered
            ? toRgba(palette.fg, 1)
            : toRgba(palette.surface, 0.85, "#ffffff");
        ctx.stroke();

        ctx.restore();

        // Decide label eligibility & priority
        let priority = 0;
        if (isSelected) priority = 100;
        else if (isHovered) priority = 95;
        else if (q && textMatch) priority = 80;
        else if (isNeighbor) priority = 70;
        else if (domainMatch && (!focusId || state.domainFilter !== "all")) {
          priority = 20 + scale * 10;
        }

        if (priority > 0) {
          labelCandidates.push({
            item,
            priority,
            alpha: Math.max(0.55, nodeAlpha),
          });
        }
      }

      // Draw crisp pill labels sorted by priority with screen-space collision avoidance
      labelCandidates.sort((a, b) => b.priority - a.priority);
      const placedBoxes: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
      let drawnCount = 0;
      const maxIdleLabels = focusId || q ? 18 : 10;

      ctx.save();
      ctx.font =
        '500 12px ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.textBaseline = "middle";
      ctx.textAlign = "center";

      for (const cand of labelCandidates) {
        if (drawnCount >= maxIdleLabels && cand.priority < 70) continue;
        const { node, sx, sy, radius } = cand.item;
        const labelText =
          node.title.length > 24 ? `${node.title.slice(0, 22)}...` : node.title;
        const textWidth = ctx.measureText(labelText).width;
        const padX = 7;
        const boxW = textWidth + padX * 2;
        const boxH = 22;
        const ly = sy + radius + 14;

        if (sx - boxW / 2 < 8 || sx + boxW / 2 > width - 8 || ly + boxH / 2 > height - 8) {
          continue;
        }

        const box = {
          x1: sx - boxW / 2 - 4,
          y1: ly - boxH / 2 - 3,
          x2: sx + boxW / 2 + 4,
          y2: ly + boxH / 2 + 3,
        };

        const overlaps = placedBoxes.some(
          (b) => !(box.x2 < b.x1 || box.x1 > b.x2 || box.y2 < b.y1 || box.y1 > b.y2)
        );
        if (overlaps && cand.priority < 90) continue;

        placedBoxes.push(box);
        drawnCount += 1;

        ctx.globalAlpha = cand.alpha;
        ctx.fillStyle = toRgba(palette.surface, 0.88, "#161b22");
        ctx.strokeStyle =
          cand.priority >= 90
            ? toRgba(palette.accent, 1)
            : toRgba(palette.border, 0.9, "#2c3543");
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(sx - boxW / 2, ly - boxH / 2, boxW, boxH, 6);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = toRgba(palette.fg, 1, "#edf1f7");
        ctx.fillText(labelText, sx, ly);
      }
      ctx.restore();

      scheduleFrame();
    };

    scheduleFrame();

    return () => {
      stopFrame();
      ro.disconnect();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      container.removeEventListener(
        "contentvisibilityautostatechange",
        onContentVisibility
      );
      colorSchemeQuery.removeEventListener("change", onColorSchemeChange);
    };
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
    };
    velocityRef.current = { vyaw: 0, vpitch: 0 };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;

    if (dragRef.current.active) {
      const dx = e.clientX - dragRef.current.lastX;
      const dy = e.clientY - dragRef.current.lastY;
      if (
        !dragRef.current.moved &&
        Math.hypot(e.clientX - dragRef.current.startX, e.clientY - dragRef.current.startY) > 4
      ) {
        dragRef.current.moved = true;
      }
      if (dragRef.current.moved) {
        const dyaw = dx * 0.0065;
        const dpitch = dy * 0.0055;
        targetCameraRef.current.yaw += dyaw;
        targetCameraRef.current.pitch = Math.max(
          -1.15,
          Math.min(1.15, targetCameraRef.current.pitch + dpitch)
        );
        velocityRef.current = { vyaw: dyaw * 0.55, vpitch: dpitch * 0.55 };
      }
      dragRef.current.lastX = e.clientX;
      dragRef.current.lastY = e.clientY;
      return;
    }

    const hit = findHitNode(projectedRef.current, px, py);
    setHoveredId(hit?.node.id ?? null);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const wasClick = dragRef.current.active && !dragRef.current.moved;
    dragRef.current.active = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (wasClick) {
      const rect = e.currentTarget.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const hit = findHitNode(projectedRef.current, px, py);
      if (hit) {
        focusNodeIn3D(hit.node.id);
      } else if (inspectorOpen) {
        setInspectorOpen(false);
        setSelectedId(null);
      }
    }
  };

  const getContextPackText = async (noteMeta: SearchNote): Promise<string> => {
    const res = await fetch(
      `/api/brain/note?path=${encodeURIComponent(noteMeta.path)}`,
      { cache: "no-store" }
    );
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { error?: string };
      if (res.status === 401) {
        markSessionExpired(err.error);
      }
      throw new Error(err.error || "Could not load note for context pack");
    }
    const fullNote = (await res.json()) as NoteRecord;
    const rules = noteMetaMap.get("working-rules")?.excerpt;
    return buildContextPack({
      focusNote: fullNote,
      searchIndex: indexPayload?.searchIndex ?? null,
      workingRulesExcerpt: rules,
    });
  };

  const syncDotClass =
    syncState === "error"
      ? "bg-[var(--danger)]"
      : syncState === "offline-cache"
        ? "bg-[var(--domain-ideas)]"
        : "bg-[var(--domain-projects)]";

  return (
    <div
      ref={containerRef}
      className="graph-stage relative h-full w-full overflow-hidden bg-[var(--bg)]"
    >
      {/* Full-Screen 3D Canvas */}
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={() => setHoveredId(null)}
        className={`block h-full w-full touch-none ${
          hoveredId ? "cursor-pointer" : "cursor-grab active:cursor-grabbing"
        }`}
        aria-label="Interactive 3D second brain knowledge graph"
      />

      {/* Loading / Empty Overlay */}
      {syncState === "loading" && !graph && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)]/95 px-5 py-3 text-sm text-[var(--muted)] shadow-lg backdrop-blur">
            Loading 3D knowledge constellation...
          </div>
        </div>
      )}

      {graph && graph.nodes.length === 0 && (
        <div className="absolute inset-0 flex items-center justify-center p-6">
          <div className="max-w-sm rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 text-center shadow-lg">
            <h1 className="text-base font-semibold text-[var(--fg)]">No notes indexed yet</h1>
            <p className="mt-1 text-xs text-[var(--muted)]">
              Use Quick Capture (<kbd className="font-mono">Ctrl+K</kbd>) to add your first note.
            </p>
          </div>
        </div>
      )}

      {/* Top Floating HUD */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-wrap items-start justify-between gap-2.5 p-3.5">
        {/* Top-Left Floating Nav Bar */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)]/90 p-1.5 shadow-md backdrop-blur-md">
          <div className="flex items-center gap-2 px-2 py-1">
            <span className={`h-2 w-2 rounded-full ${syncDotClass}`} />
            <span className="text-xs font-bold tracking-tight text-[var(--fg)]">
              Brain Studio
            </span>
            <span className="hidden font-mono text-[11px] text-[var(--muted)] sm:inline">
              3D
            </span>
          </div>

          <span className="h-4 w-px bg-[var(--border)]" aria-hidden="true" />

          <Link
            href="/projects"
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[var(--muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--fg)]"
          >
            <KanbanSquare className="h-3.5 w-3.5" />
            Projects
          </Link>

          <Link
            href="/inbox"
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[var(--muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--fg)]"
          >
            <Inbox className="h-3.5 w-3.5" />
            Inbox
            {inboxCount > 0 && (
              <span className="rounded-full bg-[var(--accent)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-fg)]">
                {inboxCount}
              </span>
            )}
          </Link>

          <Link
            href="/notes"
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[var(--muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--fg)]"
          >
            <BookOpen className="h-3.5 w-3.5" />
            Notes
          </Link>

          <Link
            href="/guide"
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[var(--muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--fg)]"
          >
            <CircleHelp className="h-3.5 w-3.5" />
            How to Use
          </Link>

          <button
            type="button"
            onClick={() => setCommandOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs font-medium text-[var(--fg)] hover:border-[var(--accent)]"
          >
            <Search className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Capture</span>
            <kbd className="rounded border border-[var(--border)] px-1 font-mono text-[10px] text-[var(--muted)]">
              Ctrl K
            </kbd>
          </button>
        </div>

        {/* Top-Right Floating Controls */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)]/90 p-1.5 shadow-md backdrop-blur-md">
          <div className="inline-flex flex-wrap gap-1" role="group" aria-label="Filter by domain">
            {(["all", "core", "projects", "ideas", "inbox"] as const).map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={domainFilter === d}
                onClick={() => setDomainFilter(d)}
                className={`rounded-lg px-2 py-1 text-xs font-medium capitalize ${
                  domainFilter === d
                    ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                    : "text-[var(--muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--fg)]"
                }`}
              >
                {d}
              </button>
            ))}
          </div>

          <label className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-xs text-[var(--fg)]">
            <input
              type="checkbox"
              checked={showTagLinks}
              onChange={(e) => setShowTagLinks(e.target.checked)}
              className="accent-[var(--accent)]"
            />
            Tags
          </label>

          <input
            type="search"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Find node..."
            aria-label="Highlight graph node"
            className="w-32 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1 text-xs text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none sm:w-36"
          />

          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              aria-pressed={autoOrbit}
              onClick={() => setAutoOrbit((prev) => !prev)}
              aria-label={autoOrbit ? "Pause 3D orbit" : "Play 3D orbit"}
              title={autoOrbit ? "Pause rotation" : "Auto-rotate"}
              className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-1.5 text-[var(--fg)] hover:border-[var(--accent)]"
            >
              {autoOrbit ? (
                <Pause className="h-3.5 w-3.5" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
            </button>
            <button
              type="button"
              aria-pressed={reducedMotion}
              onClick={handleToggleReducedMotion}
              title={
                reducedMotion
                  ? "Turn off Reduced Motion (resumes 3D rotation and animations)"
                  : "Turn on Reduced Motion (pauses 3D rotation and motion effects)"
              }
              className={`rounded-lg px-2 py-1 text-xs font-medium ${
                reducedMotion
                  ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                  : "border border-[var(--border)] bg-[var(--bg)] text-[var(--fg)] hover:border-[var(--accent)]"
              }`}
            >
              Reduced Motion
            </button>
            <button
              type="button"
              aria-label="Zoom out"
              onClick={() => {
                targetCameraRef.current.distance = Math.min(
                  940,
                  targetCameraRef.current.distance + 80
                );
              }}
              className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-1.5 text-[var(--fg)] hover:border-[var(--accent)]"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label="Zoom in"
              onClick={() => {
                targetCameraRef.current.distance = Math.max(
                  220,
                  targetCameraRef.current.distance - 80
                );
              }}
              className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-1.5 text-[var(--fg)] hover:border-[var(--accent)]"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label="Reset camera view"
              title="Reset view"
              onClick={handleResetView}
              className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-1.5 text-[var(--fg)] hover:border-[var(--accent)]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void refreshIndex()}
              disabled={syncState === "syncing"}
              aria-label="Sync vault index"
              title="Sync vault"
              className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-1.5 text-[var(--fg)] hover:border-[var(--accent)] disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${
                  syncState === "syncing" ? "animate-spin" : ""
                }`}
              />
            </button>
          </div>
        </div>
      </div>

      {sessionExpired && (
        <div className="pointer-events-none absolute inset-x-0 top-16 z-20 flex justify-center px-3.5">
          <div
            role="alert"
            className="pointer-events-auto flex flex-wrap items-center gap-2.5 rounded-xl border border-[var(--danger)] bg-[var(--surface)]/95 px-3.5 py-2 text-xs shadow-lg backdrop-blur-md"
          >
            <span className="text-[var(--danger)]">
              GitHub session expired or revoked.
            </span>
            <a
              href="/api/auth/login"
              className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent)] px-2.5 py-1 font-medium text-[var(--accent-fg)] hover:opacity-95"
            >
              <GitBranch className="h-3 w-3" />
              Sign in again
            </a>
          </div>
        </div>
      )}

      {/* Bottom-Left Floating Legend & Accessible Node Stepper */}
      <div className="pointer-events-none absolute bottom-3.5 left-3.5 z-10 flex flex-wrap items-center gap-2">
        <div className="pointer-events-auto flex flex-wrap items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)]/90 px-3 py-2 text-xs shadow-md backdrop-blur-md">
          {(Object.keys(DOMAIN_META) as VaultDomain[]).map((d) => (
            <span key={d} className="inline-flex items-center gap-1.5 text-[var(--fg)]">
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: `var(${DOMAIN_META[d].cssVar})` }}
              />
              {DOMAIN_META[d].label}
            </span>
          ))}
          <span className="hidden text-[var(--muted)] md:inline">
            · Drag to orbit · Scroll to zoom · Click node to inspect
          </span>
        </div>

        <div className="pointer-events-auto inline-flex items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)]/90 p-1 shadow-md backdrop-blur-md">
          <button
            type="button"
            onClick={() => stepNode(-1)}
            aria-label="Previous node"
            className="rounded-lg p-1.5 text-[var(--fg)] hover:bg-[var(--surface-subtle)]"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <span className="px-1.5 font-mono text-[11px] text-[var(--muted)]">
            {nodes3D.length} nodes
          </span>
          <button
            type="button"
            onClick={() => stepNode(1)}
            aria-label="Next node"
            className="rounded-lg p-1.5 text-[var(--fg)] hover:bg-[var(--surface-subtle)]"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Collapsible Right Note Inspector Drawer */}
      {inspectorOpen && activeSearchNote && (
        <aside
          aria-label="Selected note inspector"
          className="absolute bottom-3.5 right-3.5 top-20 z-20 flex w-[340px] max-w-[calc(100vw-1.75rem)] flex-col justify-between overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--surface)]/95 p-5 shadow-2xl backdrop-blur-md"
        >
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded bg-[var(--surface-subtle)] px-2 py-0.5 font-mono text-xs text-[var(--muted)]">
                  {activeSearchNote.path}
                </span>
                <span className="rounded-full border border-[var(--border)] px-2.5 py-0.5 text-xs font-medium capitalize text-[var(--fg)]">
                  {activeSearchNote.status ??
                    activeSearchNote.stage ??
                    activeSearchNote.domain}
                </span>
              </div>
              <button
                type="button"
                aria-label="Close inspector"
                onClick={() => {
                  setInspectorOpen(false);
                  setSelectedId(null);
                }}
                className="rounded-lg p-1 text-[var(--muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--fg)]"
              >
                <X className="h-4 w-4" />
              </button>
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
                Fly to connected notes (
                {activeSearchNote.links.length + activeSearchNote.backlinks.length})
              </div>
              <div className="flex flex-wrap gap-1.5">
                {Array.from(
                  new Set([
                    ...activeSearchNote.links,
                    ...activeSearchNote.backlinks,
                  ])
                ).map((id) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => focusNodeIn3D(id)}
                    className="rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 font-mono text-xs text-[var(--accent)] hover:border-[var(--accent)]"
                  >
                    [[{id}]]
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-4">
            <Link
              href={`/notes/${activeSearchNote.path
                .split("/")
                .map(encodeURIComponent)
                .join("/")}`}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-medium text-[var(--accent-fg)]"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Open Note
            </Link>
            <CopyButton
              getText={() => getContextPackText(activeSearchNote)}
              label="Context Pack"
              copiedLabel="Copied Pack"
            />
          </div>
        </aside>
      )}
    </div>
  );
}
