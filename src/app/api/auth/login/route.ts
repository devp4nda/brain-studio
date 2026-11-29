import { NextRequest, NextResponse } from "next/server";
import { generateOAuthState } from "@/lib/crypto";
import { isGitHubOAuthConfigured, OAUTH_STATE_COOKIE_NAME } from "@/lib/session";

export async function GET(request: NextRequest) {
  if (!isGitHubOAuthConfigured()) {
    return NextResponse.redirect(
      new URL("/?authError=oauth_unconfigured", request.nextUrl.origin)
    );
  }

  const clientId = process.env.GITHUB_CLIENT_ID!.trim();
  const state = generateOAuthState();
  const redirectUri = `${request.nextUrl.origin}/api/auth/callback`;

  const authUrl = new URL("https://github.com/login/oauth/authorize");
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("scope", "repo");
  authUrl.searchParams.set("state", state);

  const response = NextResponse.redirect(authUrl);
  response.cookies.set(OAUTH_STATE_COOKIE_NAME, state, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: 600,
  });
  return response;
}
