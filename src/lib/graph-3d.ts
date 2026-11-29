import type { GraphEdge, GraphNode, VaultDomain } from "./types";

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Node3D extends GraphNode {
  x: number;
  y: number;
  z: number;
  baseRadius: number;
}

export interface Camera3D {
  yaw: number;
  pitch: number;
  distance: number;
  targetX: number;
  targetY: number;
  targetZ: number;
}

export interface ProjectedNode {
  node: Node3D;
  sx: number;
  sy: number;
  depth: number;
  scale: number;
  radius: number;
}

const DOMAIN_SHELL: Record<
  VaultDomain,
  { radius: number; yBase: number; ySpan: number }
> = {
  core: { radius: 78, yBase: 0, ySpan: 24 },
  projects: { radius: 175, yBase: 6, ySpan: 34 },
  ideas: { radius: 225, yBase: -64, ySpan: 42 },
  inbox: { radius: 190, yBase: 86, ySpan: 28 },
};

export function computeGraph3DLayout(
  nodes: GraphNode[],
  edges: GraphEdge[]
): Node3D[] {
  if (nodes.length === 0) return [];

  const sortedNodes = [...nodes].sort((a, b) => a.id.localeCompare(b.id));
  const byDomain = new Map<VaultDomain, GraphNode[]>();
  for (const n of sortedNodes) {
    const arr = byDomain.get(n.domain) ?? [];
    arr.push(n);
    byDomain.set(n.domain, arr);
  }

  const pos = new Map<string, Vec3>();
  const anchors = new Map<string, Vec3>();

  for (const [domain, group] of byDomain.entries()) {
    const shell = DOMAIN_SHELL[domain] ?? { radius: 165, yBase: 0, ySpan: 40 };
    const phase =
      domain === "core"
        ? 0.2
        : domain === "projects"
          ? 0.9
          : domain === "ideas"
            ? 1.7
            : 2.6;

    group.forEach((node, idx) => {
      const count = Math.max(group.length, 1);
      const theta = phase + (idx / count) * Math.PI * 2;
      const wave = Math.sin(idx * 1.7 + phase) * shell.ySpan;
      const radialJitter = count > 1 && idx % 2 === 1 ? 18 : -10;
      const r = Math.max(36, shell.radius + radialJitter);
      const p: Vec3 = {
        x: Math.cos(theta) * r,
        y: shell.yBase + wave,
        z: Math.sin(theta) * r,
      };
      pos.set(node.id, { ...p });
      anchors.set(node.id, p);
    });
  }

  const wikiEdges = edges.filter((e) => e.kind === "wikilink");

  for (let iter = 0; iter < 55; iter += 1) {
    // 3D repulsion to keep spheres and labels legible from every angle
    for (let i = 0; i < sortedNodes.length; i += 1) {
      for (let j = i + 1; j < sortedNodes.length; j += 1) {
        const a = pos.get(sortedNodes[i].id)!;
        const b = pos.get(sortedNodes[j].id)!;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dz = b.z - a.z;
        const distSq = Math.max(dx * dx + dy * dy + dz * dz, 16);
        const dist = Math.sqrt(distSq);
        if (dist < 135) {
          const push = ((135 - dist) / dist) * 0.16;
          a.x -= dx * push;
          a.y -= dy * push;
          a.z -= dz * push;
          b.x += dx * push;
          b.y += dy * push;
          b.z += dz * push;
        }
      }
    }

    // Soft spring pull along wikilinks
    for (const edge of wikiEdges) {
      const a = pos.get(edge.source);
      const b = pos.get(edge.target);
      if (!a || !b) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dz = b.z - a.z;
      const dist = Math.max(Math.sqrt(dx * dx + dy * dy + dz * dz), 1);
      if (dist > 145) {
        const pull = ((dist - 145) / dist) * 0.045;
        a.x += dx * pull;
        a.y += dy * pull;
        a.z += dz * pull;
        b.x -= dx * pull;
        b.y -= dy * pull;
        b.z -= dz * pull;
      }
    }

    // Gentle anchor gravity to preserve domain structure
    for (const node of sortedNodes) {
      const p = pos.get(node.id)!;
      const anchor = anchors.get(node.id)!;
      p.x += (anchor.x - p.x) * 0.045;
      p.y += (anchor.y - p.y) * 0.045;
      p.z += (anchor.z - p.z) * 0.045;
    }
  }

  // Re-center constellation around (0, 0, 0)
  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (const node of sortedNodes) {
    const p = pos.get(node.id)!;
    cx += p.x;
    cy += p.y;
    cz += p.z;
  }
  cx /= sortedNodes.length;
  cy /= sortedNodes.length;
  cz /= sortedNodes.length;

  return sortedNodes.map((node) => {
    const p = pos.get(node.id)!;
    return {
      ...node,
      x: Math.round((p.x - cx) * 100) / 100,
      y: Math.round((p.y - cy) * 100) / 100,
      z: Math.round((p.z - cz) * 100) / 100,
      baseRadius: 8 + Math.min(node.linkCount, 12) * 0.65,
    };
  });
}

export function rotatePoint3D(p: Vec3, yaw: number, pitch: number): Vec3 {
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const x1 = p.x * cosY - p.z * sinY;
  const z1 = p.x * sinY + p.z * cosY;

  const cosP = Math.cos(pitch);
  const sinP = Math.sin(pitch);
  const y2 = p.y * cosP - z1 * sinP;
  const z2 = p.y * sinP + z1 * cosP;

  return { x: x1, y: y2, z: z2 };
}

export function projectPoint3D(
  p: Vec3,
  camera: Camera3D,
  width: number,
  height: number,
  fov = 560
): { sx: number; sy: number; depth: number; scale: number } {
  const translated: Vec3 = {
    x: p.x - camera.targetX,
    y: p.y - camera.targetY,
    z: p.z - camera.targetZ,
  };
  const rotated = rotatePoint3D(translated, camera.yaw, camera.pitch);
  const denom = Math.max(40, camera.distance + rotated.z);
  const scale = fov / denom;
  return {
    sx: width / 2 + rotated.x * scale,
    sy: height / 2 + rotated.y * scale,
    depth: rotated.z,
    scale,
  };
}

export function computeOrbitAnglesForNode(node: Vec3): {
  yaw: number;
  pitch: number;
} {
  const yaw = Math.atan2(-node.x, -node.z);
  const rXZ = Math.hypot(node.x, node.z);
  const pitch = Math.max(-1.05, Math.min(1.05, Math.atan2(-node.y, rXZ)));
  return { yaw, pitch };
}

export function findHitNode(
  projected: ProjectedNode[],
  pointerX: number,
  pointerY: number
): ProjectedNode | null {
  const frontToBack = [...projected].sort((a, b) => a.depth - b.depth);
  for (const item of frontToBack) {
    const dx = pointerX - item.sx;
    const dy = pointerY - item.sy;
    const hitRadius = Math.max(18, item.radius + 8);
    if (dx * dx + dy * dy <= hitRadius * hitRadius) {
      return item;
    }
  }
  return null;
}

function parseRgbChannels(color: string): [number, number, number] | null {
  const trimmed = color.trim();
  const hex6 = trimmed.match(/^#([0-9a-f]{6})$/i);
  if (hex6) {
    const int = parseInt(hex6[1], 16);
    return [(int >> 16) & 255, (int >> 8) & 255, int & 255];
  }
  const hex3 = trimmed.match(/^#([0-9a-f]{3})$/i);
  if (hex3) {
    const [r, g, b] = hex3[1].split("").map((ch) => parseInt(ch + ch, 16));
    return [r, g, b];
  }
  const rgbMatch = trimmed.match(
    /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*[\d.]+\s*)?\)$/i
  );
  if (rgbMatch) {
    return [
      Math.min(255, Number(rgbMatch[1])),
      Math.min(255, Number(rgbMatch[2])),
      Math.min(255, Number(rgbMatch[3])),
    ];
  }
  return null;
}

export function toRgba(
  color: string,
  alpha: number,
  fallbackHex = "#60a5fa"
): string {
  const clamped = Math.max(0, Math.min(1, alpha));
  const channels =
    parseRgbChannels(color) ?? parseRgbChannels(fallbackHex) ?? [96, 165, 250];
  return `rgba(${channels[0]}, ${channels[1]}, ${channels[2]}, ${clamped})`;
}
