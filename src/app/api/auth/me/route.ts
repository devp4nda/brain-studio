import { NextResponse } from "next/server";
import {
  getActiveSession,
  getRepoConfig,
  isGitHubOAuthConfigured,
  isLocalPreviewAllowed,
} from "@/lib/session";
import type { SessionInfo } from "@/lib/types";

export async function GET() {
  const cfg = getRepoConfig();
  const repo = `${cfg.owner}/${cfg.repo}`;

  const session = await getActiveSession();
  if (session) {
    const info: SessionInfo = {
      authenticated: true,
      mode: "github",
      login: session.login,
      repo,
    };
    return NextResponse.json(info);
  }

  if (isLocalPreviewAllowed()) {
    const info: SessionInfo = {
      authenticated: true,
      mode: "local-preview",
      login: cfg.allowedLogin,
      repo: "local-vault-preview",
    };
    return NextResponse.json(info);
  }

  const info: SessionInfo = {
    authenticated: false,
    mode: isGitHubOAuthConfigured() ? "github" : "unconfigured",
    repo,
  };
  return NextResponse.json(info);
}
