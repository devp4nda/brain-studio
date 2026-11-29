import { cookies } from "next/headers";
import { decryptSession, encryptSession, type SessionPayload } from "./crypto";

export const SESSION_COOKIE_NAME =
  process.env.NODE_ENV === "production"
    ? "__Host-brain_studio_session"
    : "brain_studio_session";
export const OAUTH_STATE_COOKIE_NAME =
  process.env.NODE_ENV === "production"
    ? "__Host-brain_studio_oauth_state"
    : "brain_studio_oauth_state";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7;

export function getRepoConfig() {
  return {
    owner: process.env.BRAIN_REPO_OWNER?.trim() || "devp4nda",
    repo: process.env.BRAIN_REPO_NAME?.trim() || "second-brain",
    branch: process.env.BRAIN_REPO_BRANCH?.trim() || "main",
    allowedLogin: process.env.GITHUB_ALLOWED_LOGIN?.trim() || "devp4nda",
  };
}

export function isGitHubOAuthConfigured(): boolean {
  return Boolean(
    process.env.GITHUB_CLIENT_ID?.trim() &&
      process.env.GITHUB_CLIENT_SECRET?.trim() &&
      process.env.SESSION_SECRET?.trim()
  );
}

/**
 * Local filesystem preview is strictly restricted to non-production builds when
 * BRAIN_LOCAL_VAULT_PATH is explicitly provided and GitHub OAuth is not configured.
 */
export function isLocalPreviewAllowed(): boolean {
  return (
    process.env.NODE_ENV !== "production" &&
    Boolean(process.env.BRAIN_LOCAL_VAULT_PATH?.trim()) &&
    !isGitHubOAuthConfigured()
  );
}

export async function getActiveSession(): Promise<SessionPayload | null> {
  const secret = process.env.SESSION_SECRET?.trim();
  if (!secret) return null;
  const cookieStore = await cookies();
  const raw = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!raw) return null;
  const session = decryptSession(raw, secret);
  if (!session) return null;

  const { allowedLogin } = getRepoConfig();
  if (session.login.toLowerCase() !== allowedLogin.toLowerCase()) {
    return null;
  }
  return session;
}

export async function setSessionCookie(payload: SessionPayload): Promise<void> {
  const secret = process.env.SESSION_SECRET?.trim();
  if (!secret) {
    throw new Error("SESSION_SECRET is missing.");
  }
  const encrypted = encryptSession(payload, secret);
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, encrypted, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
  cookieStore.delete("brain_studio_session");
}
