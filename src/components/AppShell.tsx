"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import {
  BookOpen,
  CircleHelp,
  GitBranch,
  Inbox,
  KanbanSquare,
  Lock,
  LogOut,
  Network,
  Plus,
  RefreshCw,
  Search,
} from "lucide-react";
import { useBrain } from "./BrainProvider";
import { CommandModal } from "./CommandModal";

export function AppShell({
  children,
  immersive = false,
}: {
  children: React.ReactNode;
  immersive?: boolean;
}) {
  const pathname = usePathname();
  const {
    session,
    sessionLoading,
    sessionExpired,
    indexPayload,
    syncState,
    syncError,
    setCommandOpen,
    refreshIndex,
    logout,
  } = useBrain();
  const authError = useSyncExternalStore(
    () => () => {},
    () => new URLSearchParams(window.location.search).get("authError"),
    () => null
  );

  const notes = indexPayload?.searchIndex.notes ?? [];
  const inboxCount = notes.filter((n) => n.domain === "inbox").length;

  const navItems = [
    { href: "/graph", label: "Knowledge Graph", icon: Network },
    { href: "/projects", label: "Project Board", icon: KanbanSquare },
    { href: "/inbox", label: "Inbox", icon: Inbox, count: inboxCount },
    { href: "/notes", label: "All Notes", icon: BookOpen },
    { href: "/guide", label: "How to Use", icon: CircleHelp },
  ];

  const syncLabel =
    syncState === "loading"
      ? "Loading..."
      : syncState === "syncing"
        ? "Syncing..."
        : syncState === "offline-cache"
          ? "Cached (Offline)"
          : syncState === "error"
            ? "Sync Error"
            : indexPayload?.mode === "local-preview"
              ? "Local Vault Preview"
              : `Synced ${indexPayload?.headSha?.slice(0, 7) ?? ""}`;

  if (sessionLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="w-full max-w-sm space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 text-center">
          <progress
            aria-label="Checking vault session"
            className="loading-spinner mx-auto block"
          />
          <p className="text-sm text-[var(--muted)]">Checking vault session...</p>
        </div>
      </div>
    );
  }

  if (!session?.authenticated) {
    const errorMessages: Record<string, string> = {
      forbidden: "That GitHub account is not allowlisted for this private brain.",
      oauth_unconfigured:
        "GitHub OAuth environment variables are not configured on this host yet.",
      redirect_uri_mismatch:
        "GitHub OAuth Redirect URI mismatch. Check that your OAuth App callback URL matches this domain's /api/auth/callback exactly.",
      incorrect_client_credentials:
        "GitHub rejected GITHUB_CLIENT_ID or GITHUB_CLIENT_SECRET. Verify both values in Vercel Environment Variables.",
      bad_verification_code:
        "The GitHub authorization code expired or was already used. Please click Sign in with GitHub again.",
      access_denied: "GitHub sign-in was canceled before authorization completed.",
      session_expired:
        "Your GitHub session expired or was revoked. Please sign in again.",
    };
    const errorMessage = authError
      ? (errorMessages[authError] ??
          `Sign-in failed (${authError}). Please try again.`)
      : sessionExpired
        ? errorMessages.session_expired
        : null;

    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="w-full max-w-md space-y-5 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-7 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[var(--surface-subtle)] text-[var(--accent)]">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-semibold text-[var(--fg)]">Brain Studio</h1>
              <p className="text-xs text-[var(--muted)]">
                Private viewer &amp; editor for{" "}
                <code className="font-mono">{session?.repo ?? "devp4nda/second-brain"}</code>
              </p>
            </div>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="rounded-lg border border-[var(--danger)] px-3.5 py-2.5 text-xs text-[var(--danger)]"
            >
              {errorMessage}
            </div>
          )}

          <p className="text-sm leading-relaxed text-[var(--muted)]">
            Sign in with your allowlisted GitHub account to browse your Knowledge Graph,
            manage project cards, and commit Markdown updates directly to your private vault.
          </p>

          {session?.mode === "unconfigured" ? (
            <div className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5 text-xs text-[var(--fg)]">
              <div className="font-semibold">Setup needed before sign-in</div>
              <p className="text-[var(--muted)]">
                Set <code className="font-mono">GITHUB_CLIENT_ID</code>,{" "}
                <code className="font-mono">GITHUB_CLIENT_SECRET</code>, and{" "}
                <code className="font-mono">SESSION_SECRET</code> (or set{" "}
                <code className="font-mono">BRAIN_LOCAL_VAULT_PATH</code> in dev mode).
              </p>
            </div>
          ) : (
            <a
              href="/api/auth/login"
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-medium text-[var(--accent-fg)] hover:opacity-95"
            >
              <GitBranch className="h-4 w-4" />
              Sign in with GitHub
            </a>
          )}
        </div>
      </div>
    );
  }

  if (immersive) {
    return (
      <div className="relative h-[100dvh] w-full overflow-hidden bg-[var(--bg)] text-[var(--fg)]">
        {children}
        <CommandModal />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--fg)]">
      <div className="mx-auto flex min-h-screen max-w-[1440px] flex-col md:flex-row">
        {/* Sidebar Navigation */}
        <aside className="flex shrink-0 flex-col justify-between border-b border-[var(--border)] bg-[var(--surface)] p-4 md:w-60 md:border-b-0 md:border-r">
          <div className="space-y-5">
            <div className="flex items-center justify-between gap-2">
              <Link href="/graph" className="space-y-0.5">
                <div className="text-sm font-bold tracking-tight text-[var(--fg)]">
                  Brain Studio
                </div>
                <div className="font-mono text-xs text-[var(--muted)]">
                  {session.repo}
                </div>
              </Link>
            </div>

            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              className="flex w-full items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs text-[var(--muted)] hover:border-[var(--accent)] hover:text-[var(--fg)]"
            >
              <span className="inline-flex items-center gap-2">
                <Search className="h-3.5 w-3.5" />
                Search or capture...
              </span>
              <kbd className="rounded border border-[var(--border)] px-1.5 py-0.5 font-mono text-[11px]">
                Ctrl K
              </kbd>
            </button>

            <nav aria-label="Primary" className="grid grid-cols-2 gap-1 md:grid-cols-1">
              {navItems.map((item) => {
                const active =
                  pathname === item.href ||
                  (item.href === "/graph" && pathname === "/") ||
                  (item.href === "/notes" && pathname.startsWith("/notes"));
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`flex items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                      active
                        ? "bg-[var(--surface-subtle)] text-[var(--fg)] ring-1 ring-[var(--border)]"
                        : "text-[var(--muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--fg)]"
                    }`}
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <Icon className="h-4 w-4" />
                      {item.label}
                    </span>
                    {typeof item.count === "number" && item.count > 0 && (
                      <span className="rounded-full bg-[var(--accent)] px-2 py-0.5 text-xs font-semibold text-[var(--accent-fg)]">
                        {item.count}
                      </span>
                    )}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="mt-4 hidden space-y-2 border-t border-[var(--border)] pt-4 md:block">
            <div className="flex items-center justify-between text-xs text-[var(--muted)]">
              <span>Signed in</span>
              <span className="font-mono font-medium text-[var(--fg)]">
                @{session.login ?? "devp4nda"}
              </span>
            </div>
            {session.mode === "github" && (
              <button
                type="button"
                onClick={logout}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs font-medium text-[var(--muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--fg)]"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </button>
            )}
          </div>
        </aside>

        {/* Main Workspace */}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface)] px-5 py-3">
            <div className="flex items-center gap-2 text-xs">
              <span
                className={`inline-block h-2 w-2 rounded-full ${
                  syncState === "error"
                    ? "bg-[var(--danger)]"
                    : syncState === "offline-cache"
                      ? "bg-[var(--domain-ideas)]"
                      : "bg-[var(--domain-projects)]"
                }`}
              />
              <span className="font-mono text-[var(--muted)]">{syncLabel}</span>
              {syncError && (
                <span className="text-[var(--danger)]">({syncError})</span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCommandOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-xs font-medium text-[var(--fg)] hover:border-[var(--accent)]"
              >
                <Plus className="h-3.5 w-3.5" />
                New Note
              </button>
              <button
                type="button"
                onClick={() => void refreshIndex()}
                disabled={syncState === "syncing"}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-xs font-medium text-[var(--fg)] hover:border-[var(--accent)] disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${
                    syncState === "syncing" ? "animate-spin" : ""
                  }`}
                />
                Sync
              </button>
            </div>
          </header>

          {sessionExpired && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--danger)] bg-[var(--surface)] px-5 py-2.5 text-xs"
            >
              <span className="text-[var(--danger)]">
                Your GitHub session expired or was revoked. Copy any unsaved edits if needed, then sign in again to resume syncing.
              </span>
              <a
                href="/api/auth/login"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-1.5 font-medium text-[var(--accent-fg)] hover:opacity-95"
              >
                <GitBranch className="h-3.5 w-3.5" />
                Sign in again
              </a>
            </div>
          )}

          <main className="flex-1 p-5">{children}</main>
        </div>
      </div>

      <CommandModal />
    </div>
  );
}
