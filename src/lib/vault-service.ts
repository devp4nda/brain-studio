import type { SessionPayload } from "./crypto";
import {
  commitGitHubNote,
  deleteGitHubNote,
  fetchGitHubHeadSha,
  fetchGitHubIndex,
  fetchGitHubNote,
  GitHubApiError,
  type GitHubTarget,
  refreshGitHubAccessToken,
} from "./github";
import {
  buildLocalIndex,
  deleteLocalNote,
  readLocalNote,
  writeLocalNote,
} from "./local-vault";
import {
  clearSessionCookie,
  getActiveSession,
  getRepoConfig,
  isLocalPreviewAllowed,
  setSessionCookie,
} from "./session";
import type { NoteRecord, VaultIndexPayload } from "./types";

async function tryRefreshSession(
  current: SessionPayload
): Promise<SessionPayload | null> {
  if (!current.refreshToken) return null;
  if (current.refreshExpiresAt && Date.now() >= current.refreshExpiresAt) {
    return null;
  }
  const clientId = process.env.GITHUB_CLIENT_ID?.trim();
  const clientSecret = process.env.GITHUB_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;

  try {
    const refreshed = await refreshGitHubAccessToken({
      refreshToken: current.refreshToken,
      clientId,
      clientSecret,
    });
    const nextRefreshToken = refreshed.refreshToken ?? current.refreshToken;
    const nextRefreshExpiresAt = refreshed.refreshToken
      ? (refreshed.refreshExpiresAt ?? current.refreshExpiresAt)
      : current.refreshExpiresAt;

    const updated: SessionPayload = {
      accessToken: refreshed.accessToken,
      login: current.login,
      issuedAt: Date.now(),
      ...(refreshed.expiresAt !== undefined
        ? { expiresAt: refreshed.expiresAt }
        : {}),
      ...(nextRefreshToken ? { refreshToken: nextRefreshToken } : {}),
      ...(nextRefreshExpiresAt !== undefined
        ? { refreshExpiresAt: nextRefreshExpiresAt }
        : {}),
    };
    await setSessionCookie(updated);
    return updated;
  } catch {
    return null;
  }
}

async function withGitHubSession<T>(
  op: (token: string, target: GitHubTarget) => Promise<T>
): Promise<T> {
  const initialSession = await getActiveSession();
  if (!initialSession) {
    throw new GitHubApiError("Authentication required.", 401);
  }

  const cfg = getRepoConfig();
  const target: GitHubTarget = {
    owner: cfg.owner,
    repo: cfg.repo,
    branch: cfg.branch,
  };

  let active = initialSession;
  let refreshedThisCall = false;

  if (
    active.refreshToken &&
    typeof active.expiresAt === "number" &&
    Date.now() >= active.expiresAt - 60_000
  ) {
    const nextSession = await tryRefreshSession(active);
    if (nextSession) {
      active = nextSession;
      refreshedThisCall = true;
    }
  }

  try {
    return await op(active.accessToken, target);
  } catch (err) {
    if (err instanceof GitHubApiError && err.status === 401) {
      if (!refreshedThisCall && active.refreshToken) {
        const nextSession = await tryRefreshSession(active);
        if (nextSession) {
          try {
            return await op(nextSession.accessToken, target);
          } catch (retryErr) {
            if (retryErr instanceof GitHubApiError && retryErr.status === 401) {
              await clearSessionCookie();
              throw new GitHubApiError(
                "GitHub session expired or revoked (401). Please sign in again.",
                401
              );
            }
            throw retryErr;
          }
        }
      }
      await clearSessionCookie();
      throw new GitHubApiError(
        "GitHub session expired or revoked (401). Please sign in again.",
        401
      );
    }
    throw err;
  }
}

async function hasLocalPreviewFallback(): Promise<boolean> {
  const session = await getActiveSession();
  return !session && isLocalPreviewAllowed();
}

export async function getVaultHeadSha(): Promise<{
  headSha: string;
  mode: "github" | "local-preview";
}> {
  if (await hasLocalPreviewFallback()) {
    return { headSha: buildLocalIndex().headSha, mode: "local-preview" };
  }
  const headSha = await withGitHubSession((token, target) =>
    fetchGitHubHeadSha(token, target)
  );
  return { headSha, mode: "github" };
}

export async function getVaultIndex(): Promise<VaultIndexPayload> {
  if (await hasLocalPreviewFallback()) {
    return buildLocalIndex();
  }
  return withGitHubSession((token, target) => fetchGitHubIndex(token, target));
}

export async function getVaultNote(notePath: string): Promise<NoteRecord> {
  if (await hasLocalPreviewFallback()) {
    return readLocalNote(notePath);
  }
  return withGitHubSession((token, target) =>
    fetchGitHubNote(token, target, notePath)
  );
}

export async function saveVaultNote(params: {
  path: string;
  content: string;
  expectedSha?: string;
  message: string;
  isCreate?: boolean;
}): Promise<NoteRecord> {
  if (await hasLocalPreviewFallback()) {
    return writeLocalNote({
      path: params.path,
      content: params.content,
      expectedSha: params.expectedSha,
      isCreate: params.isCreate,
    });
  }
  return withGitHubSession((token, target) =>
    commitGitHubNote(token, target, {
      path: params.path,
      content: params.content,
      expectedSha: params.expectedSha,
      message: params.message,
    })
  );
}

export async function removeVaultNote(params: {
  path: string;
  expectedSha: string;
  message: string;
}): Promise<void> {
  if (await hasLocalPreviewFallback()) {
    deleteLocalNote(params.path, params.expectedSha);
    return;
  }
  await withGitHubSession((token, target) =>
    deleteGitHubNote(token, target, params)
  );
}
