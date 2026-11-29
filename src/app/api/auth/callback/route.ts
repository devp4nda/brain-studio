import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { fetchAuthenticatedUser } from "@/lib/github";
import {
  clearSessionCookie,
  getRepoConfig,
  isGitHubOAuthConfigured,
  OAUTH_STATE_COOKIE_NAME,
  setSessionCookie,
} from "@/lib/session";

function safeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function GET(request: NextRequest) {
  const origin = request.nextUrl.origin;
  if (!isGitHubOAuthConfigured()) {
    return NextResponse.redirect(new URL("/?authError=oauth_unconfigured", origin));
  }

  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  const oauthError = request.nextUrl.searchParams.get("error");
  const expectedState = request.cookies.get(OAUTH_STATE_COOKIE_NAME)?.value;

  const SAFE_GITHUB_ERRORS = new Set([
    "redirect_uri_mismatch",
    "incorrect_client_credentials",
    "bad_verification_code",
    "access_denied",
  ]);

  const errorRedirect = (reason: string) => {
    const res = NextResponse.redirect(new URL(`/?authError=${reason}`, origin));
    res.cookies.delete(OAUTH_STATE_COOKIE_NAME);
    return res;
  };

  if (!state || !expectedState || !safeCompare(state, expectedState)) {
    return errorRedirect("invalid_state");
  }

  if (oauthError) {
    return errorRedirect(
      SAFE_GITHUB_ERRORS.has(oauthError) ? oauthError : "oauth_failed"
    );
  }

  if (!code) {
    return errorRedirect("invalid_state");
  }

  const redirectUri = `${origin}/api/auth/callback`;

  try {
    const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "User-Agent": "brain-studio-app",
      },
      body: JSON.stringify({
        client_id: process.env.GITHUB_CLIENT_ID!.trim(),
        client_secret: process.env.GITHUB_CLIENT_SECRET!.trim(),
        code,
        redirect_uri: redirectUri,
      }),
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });

    const tokenJson = (await tokenRes.json()) as {
      access_token?: string;
      error?: string;
      error_description?: string;
    };

    if (!tokenRes.ok || !tokenJson.access_token) {
      const codeReason =
        tokenJson.error && SAFE_GITHUB_ERRORS.has(tokenJson.error)
          ? tokenJson.error
          : "token_exchange_failed";
      console.error("GitHub token exchange failed", {
        status: tokenRes.status,
        error: tokenJson.error ?? "unknown",
      });
      return errorRedirect(codeReason);
    }

    const user = await fetchAuthenticatedUser(tokenJson.access_token);
    const { allowedLogin } = getRepoConfig();

    if (user.login.toLowerCase() !== allowedLogin.toLowerCase()) {
      await clearSessionCookie();
      return errorRedirect("forbidden");
    }

    await setSessionCookie({
      accessToken: tokenJson.access_token,
      login: user.login,
      issuedAt: Date.now(),
    });

    const response = NextResponse.redirect(new URL("/graph", origin));
    response.cookies.delete(OAUTH_STATE_COOKIE_NAME);
    return response;
  } catch {
    return errorRedirect("oauth_failed");
  }
}
