import { describe, expect, it } from "vitest";
import {
  computeGraph3DLayout,
  computeOrbitAnglesForNode,
  findHitNode,
  projectPoint3D,
  rotatePoint3D,
  toRgba,
} from "../graph-3d";
import type { GraphEdge, GraphNode } from "../types";

const SAMPLE_NODES: GraphNode[] = [
  {
    id: "working-rules",
    path: "core/working-rules.md",
    domain: "core",
    title: "Working Rules",
    status: "core",
    tags: ["workflow"],
    linkCount: 5,
  },
  {
    id: "second-brain",
    path: "projects/second-brain.md",
    domain: "projects",
    title: "Second Brain",
    status: "active",
    tags: ["ai-memory"],
    linkCount: 7,
  },
  {
    id: "context-packs",
    path: "ideas/context-packs.md",
    domain: "ideas",
    title: "Context Packs",
    status: "evergreen",
    tags: ["workflow"],
    linkCount: 4,
  },
  {
    id: "future-v2",
    path: "inbox/future-v2.md",
    domain: "inbox",
    title: "Future V2",
    status: "inbox",
    tags: ["v2"],
    linkCount: 1,
  },
];

const SAMPLE_EDGES: GraphEdge[] = [
  { source: "second-brain", target: "working-rules", kind: "wikilink" },
  { source: "second-brain", target: "context-packs", kind: "wikilink" },
  { source: "future-v2", target: "second-brain", kind: "wikilink" },
];

describe("3D graph math & layout", () => {
  it("computes deterministic finite 3D coordinates", () => {
    const first = computeGraph3DLayout(SAMPLE_NODES, SAMPLE_EDGES);
    const second = computeGraph3DLayout(SAMPLE_NODES, SAMPLE_EDGES);
    expect(first).toEqual(second);
    expect(first).toHaveLength(SAMPLE_NODES.length);
    for (const node of first) {
      expect(Number.isFinite(node.x)).toBe(true);
      expect(Number.isFinite(node.y)).toBe(true);
      expect(Number.isFinite(node.z)).toBe(true);
      expect(node.baseRadius).toBeGreaterThanOrEqual(8);
    }
  });

  it("projects closer nodes larger than distant nodes", () => {
    const cam = {
      yaw: 0,
      pitch: 0,
      distance: 520,
      targetX: 0,
      targetY: 0,
      targetZ: 0,
    };
    const origin = projectPoint3D({ x: 0, y: 0, z: 0 }, cam, 1000, 600);
    const front = projectPoint3D({ x: 0, y: 0, z: -120 }, cam, 1000, 600);
    const back = projectPoint3D({ x: 0, y: 0, z: 120 }, cam, 1000, 600);

    expect(origin.sx).toBeCloseTo(500);
    expect(origin.sy).toBeCloseTo(300);
    expect(front.scale).toBeGreaterThan(origin.scale);
    expect(origin.scale).toBeGreaterThan(back.scale);
  });

  it("rotates a target node cleanly toward the front camera axis", () => {
    const target = { x: 140, y: -45, z: 95 };
    const { yaw, pitch } = computeOrbitAnglesForNode(target);
    const rotated = rotatePoint3D(target, yaw, pitch);
    expect(rotated.x).toBeCloseTo(0, 4);
    expect(rotated.y).toBeCloseTo(0, 4);
    expect(rotated.z).toBeLessThan(0);
  });

  it("picks the front-most projected node when nodes overlap", () => {
    const layout = computeGraph3DLayout(SAMPLE_NODES, SAMPLE_EDGES);
    const hit = findHitNode(
      [
        { node: layout[0], sx: 400, sy: 300, depth: 80, scale: 0.9, radius: 10 },
        { node: layout[1], sx: 404, sy: 298, depth: -90, scale: 1.3, radius: 12 },
      ],
      402,
      300
    );
    expect(hit?.node.id).toBe(layout[1].id);
  });

  it("resolves hex, rgb, and unresolved light-dark() strings into safe rgba()", () => {
    expect(toRgba("#2563eb", 0.5)).toBe("rgba(37, 99, 235, 0.5)");
    expect(toRgba("#fff", 0.25)).toBe("rgba(255, 255, 255, 0.25)");
    expect(toRgba("rgb(10, 20, 30)", 1.5)).toBe("rgba(10, 20, 30, 1)");
    expect(toRgba("light-dark(#1d4ed8, #60a5fa)", 0.08, "#60a5fa")).toBe(
      "rgba(96, 165, 250, 0.08)"
    );
  });
});
