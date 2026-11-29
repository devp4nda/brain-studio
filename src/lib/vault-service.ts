import {
  commitGitHubNote,
  deleteGitHubNote,
  fetchGitHubIndex,
  fetchGitHubNote,
  GitHubApiError,
} from "./github";
import {
  buildLocalIndex,
  deleteLocalNote,
  readLocalNote,
  writeLocalNote,
} from "./local-vault";
import {
  getActiveSession,
  getRepoConfig,
  isLocalPreviewAllowed,
} from "./session";
import type { NoteRecord, VaultIndexPayload } from "./types";

async function resolveContext() {
  const session = await getActiveSession();
  if (session) {
    const cfg = getRepoConfig();
    return {
      kind: "github" as const,
      token: session.accessToken,
      target: { owner: cfg.owner, repo: cfg.repo, branch: cfg.branch },
    };
  }
  if (isLocalPreviewAllowed()) {
    return { kind: "local" as const };
  }
  throw new GitHubApiError("Authentication required.", 401);
}

export async function getVaultIndex(): Promise<VaultIndexPayload> {
  const ctx = await resolveContext();
  if (ctx.kind === "local") {
    return buildLocalIndex();
  }
  return fetchGitHubIndex(ctx.token, ctx.target);
}

export async function getVaultNote(notePath: string): Promise<NoteRecord> {
  const ctx = await resolveContext();
  if (ctx.kind === "local") {
    return readLocalNote(notePath);
  }
  return fetchGitHubNote(ctx.token, ctx.target, notePath);
}

export async function saveVaultNote(params: {
  path: string;
  content: string;
  expectedSha?: string;
  message: string;
  isCreate?: boolean;
}): Promise<NoteRecord> {
  const ctx = await resolveContext();
  if (ctx.kind === "local") {
    return writeLocalNote({
      path: params.path,
      content: params.content,
      expectedSha: params.expectedSha,
      isCreate: params.isCreate,
    });
  }
  return commitGitHubNote(ctx.token, ctx.target, {
    path: params.path,
    content: params.content,
    expectedSha: params.expectedSha,
    message: params.message,
  });
}

export async function removeVaultNote(params: {
  path: string;
  expectedSha: string;
  message: string;
}): Promise<void> {
  const ctx = await resolveContext();
  if (ctx.kind === "local") {
    deleteLocalNote(params.path, params.expectedSha);
    return;
  }
  await deleteGitHubNote(ctx.token, ctx.target, params);
}
