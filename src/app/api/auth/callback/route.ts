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
  const expectedState = request.cookies.get(OAUTH_STATE_COOKIE_NAME)?.value;

  const errorRedirect = (reason: string) => {
    const res = NextResponse.redirect(new URL(`/?authError=${reason}`, origin));
    res.cookies.delete(OAUTH_STATE_COOKIE_NAME);
    return res;
  };

  if (!code || !state || !expectedState || !safeCompare(state, expectedState)) {
    return errorRedirect("invalid_state");
  }

  try {
    const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        client_id: process.env.GITHUB_CLIENT_ID!.trim(),
        client_secret: process.env.GITHUB_CLIENT_SECRET!.trim(),
        code,
      }),
      cache: "no-store",
    });

    const tokenJson = (await tokenRes.json()) as {
      access_token?: string;
      error?: string;
    };

    if (!tokenRes.ok || !tokenJson.access_token) {
      return errorRedirect("token_exchange_failed");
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
