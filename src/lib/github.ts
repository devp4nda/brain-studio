import { parseNoteMarkdown } from "./frontmatter";
import type {
  ConflictErrorPayload,
  GraphIndex,
  NoteRecord,
  SearchIndex,
  VaultIndexPayload,
} from "./types";

export interface GitHubTarget {
  owner: string;
  repo: string;
  branch: string;
}

export class GitHubApiError extends Error {
  status: number;
  conflict?: ConflictErrorPayload;

  constructor(
    message: string,
    status: number,
    conflict?: ConflictErrorPayload,
    options?: ErrorOptions
  ) {
    super(message, options);
    this.status = status;
    this.conflict = conflict;
  }
}

const GITHUB_TIMEOUT_MS = 10_000;

async function fetchWithTimeout(
  fetchImpl: typeof fetch,
  url: string,
  init: RequestInit,
  timeoutMs = GITHUB_TIMEOUT_MS
): Promise<Response> {
  try {
    return await fetchImpl(url, {
      ...init,
      signal: init.signal ?? AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "TimeoutError") {
      throw new GitHubApiError("GitHub API request timed out.", 504, undefined, {
        cause: err,
      });
    }
    throw err;
  }
}

function githubHeaders(token: string): HeadersInit {
  return {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "brain-studio-app",
  };
}

function encodeRepoPath(notePath: string): string {
  return notePath
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

export async function fetchAuthenticatedUser(
  token: string,
  fetchImpl: typeof fetch = fetch
): Promise<{ login: string }> {
  const res = await fetchWithTimeout(fetchImpl, "https://api.github.com/user", {
    headers: githubHeaders(token),
    cache: "no-store",
  });
  if (!res.ok) {
    throw new GitHubApiError("Failed to verify GitHub user.", res.status);
  }
  const data = (await res.json()) as { login?: string };
  if (!data.login) {
    throw new GitHubApiError("GitHub user login missing.", 502);
  }
  return { login: data.login };
}

async function fetchRawFile(
  token: string,
  target: GitHubTarget,
  filePath: string,
  fetchImpl: typeof fetch = fetch
): Promise<{ content: string; sha: string }> {
  const url = `https://api.github.com/repos/${encodeURIComponent(target.owner)}/${encodeURIComponent(target.repo)}/contents/${encodeRepoPath(filePath)}?ref=${encodeURIComponent(target.branch)}`;
  const res = await fetchWithTimeout(fetchImpl, url, {
    headers: githubHeaders(token),
    cache: "no-store",
  });
  if (!res.ok) {
    throw new GitHubApiError(`Failed to read ${filePath} from GitHub.`, res.status);
  }
  const payload = (await res.json()) as {
    content?: string;
    encoding?: string;
    sha?: string;
  };
  if (typeof payload.content !== "string" || typeof payload.sha !== "string") {
    throw new GitHubApiError(`Unexpected GitHub payload for ${filePath}.`, 502);
  }
  const decoded =
    payload.encoding === "base64"
      ? Buffer.from(payload.content.replace(/\n/g, ""), "base64").toString("utf8")
      : payload.content;
  return { content: decoded, sha: payload.sha };
}

export async function fetchGitHubIndex(
  token: string,
  target: GitHubTarget,
  fetchImpl: typeof fetch = fetch
): Promise<VaultIndexPayload> {
  const refUrl = `https://api.github.com/repos/${encodeURIComponent(target.owner)}/${encodeURIComponent(target.repo)}/git/ref/heads/${encodeURIComponent(target.branch)}`;
  const refRes = await fetchWithTimeout(fetchImpl, refUrl, {
    headers: githubHeaders(token),
    cache: "no-store",
  });
  if (!refRes.ok) {
    throw new GitHubApiError("Unable to fetch brain repository head commit.", refRes.status);
  }
  const refJson = (await refRes.json()) as { object?: { sha?: string } };
  const headSha = refJson.object?.sha ?? "unknown";

  const [graphFile, searchFile] = await Promise.all([
    fetchRawFile(token, target, ".brain/graph-index.json", fetchImpl),
    fetchRawFile(token, target, ".brain/search-index.json", fetchImpl),
  ]);

  const graphIndex = JSON.parse(graphFile.content) as GraphIndex;
  const searchIndex = JSON.parse(searchFile.content) as SearchIndex;

  return {
    headSha,
    graphIndex,
    searchIndex,
    mode: "github",
    repoLabel: `${target.owner}/${target.repo}`,
  };
}

export async function fetchGitHubNote(
  token: string,
  target: GitHubTarget,
  notePath: string,
  fetchImpl: typeof fetch = fetch
): Promise<NoteRecord> {
  const { content, sha } = await fetchRawFile(token, target, notePath, fetchImpl);
  const parsed = parseNoteMarkdown(content, notePath);
  return {
    path: notePath,
    sha,
    content,
    frontmatter: parsed.frontmatter,
    body: parsed.body,
    wikilinks: parsed.wikilinks,
  };
}

export async function commitGitHubNote(
  token: string,
  target: GitHubTarget,
  params: {
    path: string;
    content: string;
    expectedSha?: string;
    message: string;
  },
  fetchImpl: typeof fetch = fetch
): Promise<NoteRecord> {
  const url = `https://api.github.com/repos/${encodeURIComponent(target.owner)}/${encodeURIComponent(target.repo)}/contents/${encodeRepoPath(params.path)}`;
  const body = {
    message: params.message,
    content: Buffer.from(params.content, "utf8").toString("base64"),
    branch: target.branch,
    ...(params.expectedSha ? { sha: params.expectedSha } : {}),
  };

  const res = await fetchWithTimeout(fetchImpl, url, {
    method: "PUT",
    headers: {
      ...githubHeaders(token),
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  if (res.status === 409 || res.status === 422) {
    // Load latest remote state so client UI can preserve unsaved edits and offer clean recovery
    try {
      const latest = await fetchRawFile(token, target, params.path, fetchImpl);
      if (!params.expectedSha || latest.sha !== params.expectedSha) {
        throw new GitHubApiError("Conflict detected on GitHub.", 409, {
          error: "conflict",
          message:
            "This note was updated on GitHub after you opened it. Choose how to resolve without losing your draft.",
          remoteSha: latest.sha,
          remoteContent: latest.content,
        });
      }
    } catch (err) {
      if (err instanceof GitHubApiError && err.status === 409) throw err;
    }
    const text = await res.text();
    throw new GitHubApiError(`GitHub rejected commit: ${text}`, res.status);
  }

  if (!res.ok) {
    const text = await res.text();
    throw new GitHubApiError(`GitHub commit failed (${res.status}): ${text}`, res.status);
  }

  const json = (await res.json()) as { content?: { sha?: string } };
  const newSha = json.content?.sha ?? "";
  const parsed = parseNoteMarkdown(params.content, params.path);
  return {
    path: params.path,
    sha: newSha,
    content: params.content,
    frontmatter: parsed.frontmatter,
    body: parsed.body,
    wikilinks: parsed.wikilinks,
  };
}

export async function deleteGitHubNote(
  token: string,
  target: GitHubTarget,
  params: {
    path: string;
    expectedSha: string;
    message: string;
  },
  fetchImpl: typeof fetch = fetch
): Promise<void> {
  const url = `https://api.github.com/repos/${encodeURIComponent(target.owner)}/${encodeURIComponent(target.repo)}/contents/${encodeRepoPath(params.path)}`;
  const res = await fetchWithTimeout(fetchImpl, url, {
    method: "DELETE",
    headers: {
      ...githubHeaders(token),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      message: params.message,
      sha: params.expectedSha,
      branch: target.branch,
    }),
  });

  if (res.status === 409 || res.status === 422) {
    const latest = await fetchRawFile(token, target, params.path, fetchImpl);
    throw new GitHubApiError("Conflict deleting note.", 409, {
      error: "conflict",
      message: "This note changed on GitHub before deletion.",
      remoteSha: latest.sha,
      remoteContent: latest.content,
    });
  }
  if (!res.ok) {
    throw new GitHubApiError(`Failed to delete ${params.path}.`, res.status);
  }
}
