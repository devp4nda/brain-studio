import type { NoteFrontmatter, VaultDomain } from "./types";

function unquote(value: string): string {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function asStringArray(val: string | string[] | undefined): string[] {
  if (Array.isArray(val)) return val.map((v) => v.trim()).filter(Boolean);
  if (typeof val === "string" && val.trim()) return [val.trim()];
  return [];
}

function inferDomain(notePath: string): VaultDomain {
  const first = notePath.split("/")[0];
  if (first === "core" || first === "projects" || first === "ideas" || first === "inbox") {
    return first;
  }
  return "inbox";
}

export function extractWikilinks(body: string): string[] {
  const withoutCode = body.replace(/```[\s\S]*?```/g, "");
  const matches = withoutCode.matchAll(/\[\[([^[\]]+)\]\]/g);
  const unique = new Set<string>();
  for (const m of matches) {
    const rawTarget = m[1].split("|")[0].split("#")[0].trim();
    if (rawTarget) unique.add(rawTarget);
  }
  return Array.from(unique);
}

export function extractExcerpt(body: string): string {
  const withoutCode = body.replace(/```[\s\S]*?```/g, "");
  const lines = withoutCode.split("\n");
  const prose: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (
      !trimmed ||
      trimmed.startsWith("#") ||
      trimmed.startsWith("---") ||
      trimmed.startsWith("|") ||
      trimmed.startsWith("<!--")
    ) {
      continue;
    }
    const clean = trimmed
      .replace(/^[-*+]\s+/, "")
      .replace(/^\d+\.\s+/, "")
      .replace(/\[\[([^[\]|]+)\|([^[\]]+)\]\]/g, "$2")
      .replace(/\[\[([^[\]]+)\]\]/g, "$1")
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/[`*_~]/g, "");
    if (clean) prose.push(clean);
  }
  const joined = prose.join(" ").replace(/\s+/g, " ").trim();
  return joined.length > 180 ? `${joined.slice(0, 177).trimEnd()}...` : joined;
}

export function parseNoteMarkdown(raw: string, notePath: string): {
  frontmatter: NoteFrontmatter;
  body: string;
  wikilinks: string[];
} {
  const normalized = raw.replace(/\r\n/g, "\n");
  const stem = notePath.split("/").pop()?.replace(/\.md$/i, "") ?? "note";
  const domain = inferDomain(notePath);
  const rawMap: Record<string, string | string[]> = {};
  let body = normalized;

  if (normalized.startsWith("---\n")) {
    const endIdx = normalized.indexOf("\n---\n", 4);
    if (endIdx !== -1) {
      const yamlBlock = normalized.slice(4, endIdx);
      body = normalized.slice(endIdx + 5);
      let currentListKey: string | null = null;

      for (const rawLine of yamlBlock.split("\n")) {
        const line = rawLine.replace(/\s+#.*$/, "");
        if (!line.trim()) continue;

        const listMatch = line.match(/^\s*-\s+(.+)$/);
        if (listMatch && currentListKey) {
          const existing = Array.isArray(rawMap[currentListKey])
            ? (rawMap[currentListKey] as string[])
            : [];
          existing.push(unquote(listMatch[1]));
          rawMap[currentListKey] = existing;
          continue;
        }

        const kvMatch = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
        if (!kvMatch) {
          currentListKey = null;
          continue;
        }
        const [, key, rawVal] = kvMatch;
        const val = rawVal.trim();
        if (val === "") {
          rawMap[key] = [];
          currentListKey = key;
        } else if (val.startsWith("[") && val.endsWith("]")) {
          const inner = val.slice(1, -1).trim();
          rawMap[key] = inner
            ? inner.split(",").map((s) => unquote(s)).filter(Boolean)
            : [];
          currentListKey = null;
        } else {
          rawMap[key] = unquote(val);
          currentListKey = null;
        }
      }
    }
  }

  const firstH1 = body.match(/^#\s+(.+)$/m)?.[1]?.trim();
  const id = typeof rawMap.id === "string" && rawMap.id ? rawMap.id : stem;
  const title =
    typeof rawMap.title === "string" && rawMap.title
      ? rawMap.title
      : firstH1 || stem;
  const defaultType =
    domain === "projects"
      ? "project"
      : domain === "ideas"
        ? "idea"
        : domain === "core"
          ? "core"
          : "inbox";

  const frontmatter: NoteFrontmatter = {
    id,
    title,
    type:
      typeof rawMap.type === "string" && rawMap.type ? rawMap.type : defaultType,
    ...(typeof rawMap.status === "string" && rawMap.status
      ? { status: rawMap.status }
      : {}),
    ...(typeof rawMap.stage === "string" && rawMap.stage
      ? { stage: rawMap.stage }
      : {}),
    stack: asStringArray(rawMap.stack),
    ...(typeof rawMap.repo === "string" && rawMap.repo
      ? { repo: rawMap.repo }
      : {}),
    tags: asStringArray(rawMap.tags),
    ...(typeof rawMap.updated === "string" && rawMap.updated
      ? { updated: rawMap.updated }
      : {}),
  };

  return {
    frontmatter,
    body,
    wikilinks: extractWikilinks(body),
  };
}

function serializeYamlValue(key: string, value: string | string[]): string[] {
  if (Array.isArray(value)) {
    if (value.length === 0) return [];
    return [`${key}:`, ...value.map((item) => `  - ${formatScalar(item)}`)];
  }
  if (!value.trim()) return [];
  return [`${key}: ${formatScalar(value)}`];
}

function formatScalar(val: string): string {
  if (/[:#[\]{}&*!|>'"%@`]/.test(val) || val.trim() !== val) {
    return JSON.stringify(val);
  }
  return val;
}

export function serializeFrontmatter(fm: NoteFrontmatter): string {
  const orderedKeys: Array<keyof NoteFrontmatter> = [
    "id",
    "title",
    "type",
    "status",
    "stage",
    "stack",
    "repo",
    "tags",
    "updated",
  ];
  const lines: string[] = ["---"];
  for (const key of orderedKeys) {
    const val = fm[key];
    if (val === undefined) continue;
    lines.push(...serializeYamlValue(key, val));
  }
  lines.push("---");
  return lines.join("\n");
}

export function updateNoteFrontmatter(
  raw: string,
  notePath: string,
  patch: Partial<NoteFrontmatter>
): string {
  const parsed = parseNoteMarkdown(raw, notePath);
  const merged: NoteFrontmatter = {
    ...parsed.frontmatter,
    ...patch,
    stack: patch.stack ?? parsed.frontmatter.stack,
    tags: patch.tags ?? parsed.frontmatter.tags,
  };
  const cleanBody = parsed.body.replace(/^\n+/, "");
  return `${serializeFrontmatter(merged)}\n\n${cleanBody}`;
}
