import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { extractExcerpt, parseNoteMarkdown } from "./frontmatter";
import { GitHubApiError } from "./github";
import type {
  GraphEdge,
  GraphIndex,
  GraphNode,
  NoteRecord,
  SearchIndex,
  SearchNote,
  VaultDomain,
  VaultIndexPayload,
} from "./types";

const DOMAINS: VaultDomain[] = ["core", "projects", "ideas", "inbox"];
const DOMAIN_RANK = new Map(DOMAINS.map((d, i) => [d, i]));

function computeBlobSha(content: string): string {
  const buf = Buffer.from(content, "utf8");
  const header = Buffer.from(`blob ${buf.length}\0`, "utf8");
  return crypto.createHash("sha1").update(header).update(buf).digest("hex");
}

function getVaultRoot(): string {
  const root = process.env.BRAIN_LOCAL_VAULT_PATH?.trim();
  if (!root || !fs.existsSync(root)) {
    throw new Error("BRAIN_LOCAL_VAULT_PATH does not point to an existing vault folder.");
  }
  return path.resolve(root);
}

function resolveVaultFile(vaultRoot: string, notePath: string): string {
  const resolved = path.resolve(vaultRoot, notePath);
  const rel = path.relative(vaultRoot, resolved);
  if (rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new Error("Path escapes vault root.");
  }
  return resolved;
}

function listDomainMarkdown(vaultRoot: string, domain: VaultDomain): string[] {
  const dir = path.join(vaultRoot, domain);
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];

  function walk(cur: string) {
    for (const entry of fs.readdirSync(cur, { withFileTypes: true })) {
      if (entry.name.startsWith(".")) continue;
      const full = path.join(cur, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (
        entry.isFile() &&
        entry.name.endsWith(".md") &&
        entry.name !== "_template.md"
      ) {
        results.push(path.relative(vaultRoot, full).split(path.sep).join("/"));
      }
    }
  }

  walk(dir);
  return results.sort();
}

export function buildLocalIndex(): VaultIndexPayload {
  const vaultRoot = getVaultRoot();
  const rawNotes: Array<{
    id: string;
    stem: string;
    path: string;
    domain: VaultDomain;
    title: string;
    type: string;
    status?: string;
    stage?: string;
    repo?: string;
    stack: string[];
    tags: string[];
    updated?: string;
    excerpt: string;
    headings: string[];
    rawLinks: string[];
    sha: string;
  }> = [];

  for (const domain of DOMAINS) {
    for (const rel of listDomainMarkdown(vaultRoot, domain)) {
      const full = resolveVaultFile(vaultRoot, rel);
      const raw = fs.readFileSync(full, "utf8");
      const { frontmatter, body, wikilinks } = parseNoteMarkdown(raw, rel);
      const stem = path.basename(rel, ".md");
      const headings = body
        .replace(/```[\s\S]*?```/g, "")
        .split("\n")
        .map((l) => l.trim().match(/^#{2,3}\s+(.+)$/)?.[1]?.trim())
        .filter((h): h is string => Boolean(h));

      rawNotes.push({
        id: frontmatter.id,
        stem,
        path: rel,
        domain,
        title: frontmatter.title,
        type: frontmatter.type,
        status: frontmatter.status,
        stage: frontmatter.stage,
        repo: frontmatter.repo,
        stack: frontmatter.stack,
        tags: frontmatter.tags,
        updated: frontmatter.updated,
        excerpt: extractExcerpt(body),
        headings,
        rawLinks: wikilinks,
        sha: computeBlobSha(raw),
      });
    }
  }

  rawNotes.sort((a, b) => {
    const da = DOMAIN_RANK.get(a.domain) ?? 99;
    const db = DOMAIN_RANK.get(b.domain) ?? 99;
    if (da !== db) return da - db;
    return a.id.localeCompare(b.id) || a.path.localeCompare(b.path);
  });

  const targetMap = new Map<string, string>();
  for (const n of rawNotes) {
    targetMap.set(n.id.toLowerCase(), n.id);
    targetMap.set(n.stem.toLowerCase(), n.id);
    targetMap.set(n.path.replace(/\.md$/i, "").toLowerCase(), n.id);
  }

  const backlinkMap = new Map<string, Set<string>>(rawNotes.map((n) => [n.id, new Set()]));
  const edgeKeys = new Set<string>();
  const edges: GraphEdge[] = [];

  const notesWithLinks = rawNotes.map((n) => {
    const linksSet = new Set<string>();
    for (const rawTarget of n.rawLinks) {
      const targetId = targetMap.get(rawTarget.toLowerCase());
      if (targetId && targetId !== n.id) linksSet.add(targetId);
    }
    const links = Array.from(linksSet).sort();
    for (const targetId of links) {
      backlinkMap.get(targetId)?.add(n.id);
      const key = `${n.id}->${targetId}`;
      if (!edgeKeys.has(key)) {
        edgeKeys.add(key);
        edges.push({ source: n.id, target: targetId, kind: "wikilink" });
      }
    }
    return { ...n, links };
  });

  for (let i = 0; i < notesWithLinks.length; i += 1) {
    for (let j = i + 1; j < notesWithLinks.length; j += 1) {
      const a = notesWithLinks[i];
      const b = notesWithLinks[j];
      const shared = a.tags.filter((t) => b.tags.includes(t)).sort();
      if (shared.length > 0) {
        edges.push({ source: a.id, target: b.id, kind: "sharedTag", tag: shared[0] });
      }
    }
  }

  const searchNotes: SearchNote[] = notesWithLinks.map((n) => ({
    id: n.id,
    path: n.path,
    domain: n.domain,
    title: n.title,
    type: n.type,
    ...(n.status ? { status: n.status } : {}),
    ...(n.stage ? { stage: n.stage } : {}),
    ...(n.repo ? { repo: n.repo } : {}),
    stack: n.stack,
    tags: n.tags,
    ...(n.updated ? { updated: n.updated } : {}),
    excerpt: n.excerpt,
    headings: n.headings,
    links: n.links,
    backlinks: Array.from(backlinkMap.get(n.id) ?? []).sort(),
  }));

  const graphNodes: GraphNode[] = searchNotes.map((n) => ({
    id: n.id,
    path: n.path,
    domain: n.domain,
    title: n.title,
    status: n.status ?? n.stage ?? n.domain,
    tags: n.tags,
    linkCount: n.links.length + n.backlinks.length,
  }));

  const graphIndex: GraphIndex = {
    version: 1,
    domains: DOMAINS,
    nodes: graphNodes,
    edges,
  };
  const searchIndex: SearchIndex = { version: 1, notes: searchNotes };

  const headHash = crypto
    .createHash("sha1")
    .update(notesWithLinks.map((n) => `${n.path}:${n.sha}`).join("|"))
    .digest("hex");

  return {
    headSha: `local-${headHash.slice(0, 12)}`,
    graphIndex,
    searchIndex,
    mode: "local-preview",
    repoLabel: "local-vault-preview",
  };
}

export function readLocalNote(notePath: string): NoteRecord {
  const vaultRoot = getVaultRoot();
  const full = resolveVaultFile(vaultRoot, notePath);
  if (!fs.existsSync(full)) {
    throw new GitHubApiError(`Note not found: ${notePath}`, 404);
  }
  const content = fs.readFileSync(full, "utf8");
  const parsed = parseNoteMarkdown(content, notePath);
  return {
    path: notePath,
    sha: computeBlobSha(content),
    content,
    frontmatter: parsed.frontmatter,
    body: parsed.body,
    wikilinks: parsed.wikilinks,
  };
}

export function writeLocalNote(params: {
  path: string;
  content: string;
  expectedSha?: string;
  isCreate?: boolean;
}): NoteRecord {
  const vaultRoot = getVaultRoot();
  const full = resolveVaultFile(vaultRoot, params.path);
  const exists = fs.existsSync(full);

  if (params.isCreate && exists) {
    throw new GitHubApiError(`Note already exists at ${params.path}.`, 409);
  }
  if (!params.isCreate && exists) {
    const current = fs.readFileSync(full, "utf8");
    const currentSha = computeBlobSha(current);
    if (params.expectedSha && currentSha !== params.expectedSha) {
      throw new GitHubApiError("Conflict detected in local vault.", 409, {
        error: "conflict",
        message: "The local file changed after you opened it.",
        remoteSha: currentSha,
        remoteContent: current,
      });
    }
  }

  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, params.content, "utf8");
  const parsed = parseNoteMarkdown(params.content, params.path);
  return {
    path: params.path,
    sha: computeBlobSha(params.content),
    content: params.content,
    frontmatter: parsed.frontmatter,
    body: parsed.body,
    wikilinks: parsed.wikilinks,
  };
}

export function deleteLocalNote(notePath: string, expectedSha: string): void {
  const vaultRoot = getVaultRoot();
  const full = resolveVaultFile(vaultRoot, notePath);
  if (!fs.existsSync(full)) {
    throw new GitHubApiError(`Note not found: ${notePath}`, 404);
  }
  const current = fs.readFileSync(full, "utf8");
  const currentSha = computeBlobSha(current);
  if (currentSha !== expectedSha) {
    throw new GitHubApiError("Conflict deleting local note.", 409, {
      error: "conflict",
      message: "The local file changed before deletion.",
      remoteSha: currentSha,
      remoteContent: current,
    });
  }
  fs.unlinkSync(full);
}
