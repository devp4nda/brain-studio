import type { VaultDomain } from "./types";

export const ALLOWED_DOMAINS: readonly VaultDomain[] = [
  "core",
  "projects",
  "ideas",
  "inbox",
] as const;

export function validateVaultPath(rawPath: string): {
  ok: true;
  path: string;
  domain: VaultDomain;
} | {
  ok: false;
  error: string;
} {
  if (!rawPath || typeof rawPath !== "string") {
    return { ok: false, error: "Note path is required." };
  }
  if (rawPath.includes("\0") || rawPath.includes("\\")) {
    return { ok: false, error: "Invalid path characters." };
  }
  const trimmed = rawPath.trim();
  if (trimmed.startsWith("/") || trimmed.includes("..")) {
    return { ok: false, error: "Path traversal is not allowed." };
  }
  const segments = trimmed.split("/").filter(Boolean);
  if (segments.length < 2 || segments.join("/") !== trimmed) {
    return { ok: false, error: "Path must target a note inside a vault folder." };
  }
  const domain = segments[0] as VaultDomain;
  if (!ALLOWED_DOMAINS.includes(domain)) {
    return {
      ok: false,
      error: "Path must live inside core/, projects/, ideas/, or inbox/.",
    };
  }
  const fileName = segments[segments.length - 1];
  if (!fileName.endsWith(".md") || fileName.startsWith(".") || fileName === "_template.md") {
    return { ok: false, error: "Target must be a non-template .md note." };
  }
  return { ok: true, path: trimmed, domain };
}

export function slugifyNoteId(input: string): string {
  const cleaned = input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || "untitled-note";
}

export function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}
