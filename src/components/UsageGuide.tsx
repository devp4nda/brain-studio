"use client";

import Link from "next/link";
import { useState } from "react";
import {
  Check,
  Copy,
  KanbanSquare,
  Network,
  Plus,
  ShieldCheck,
} from "lucide-react";
import { useBrain } from "./BrainProvider";

const FOLDERS = [
  {
    name: "core/",
    badge: "Core",
    cssVar: "--domain-core",
    purpose:
      "Living profile, engineering rules, and preferred stack. Read by AI assistants when context matters.",
    example: "core/working-rules.md",
  },
  {
    name: "projects/",
    badge: "Projects",
    cssVar: "--domain-projects",
    purpose:
      "One note per software build. YAML status drives the Project Board, and ## Current Session / Next Steps holds cross-assistant handoffs.",
    example: "projects/second-brain.md",
  },
  {
    name: "ideas/",
    badge: "Ideas",
    cssVar: "--domain-ideas",
    purpose:
      "Mental models, research notes, and architecture patterns linked across projects via [[wikilinks]].",
    example: "ideas/portable-context-packs.md",
  },
  {
    name: "inbox/",
    badge: "Inbox",
    cssVar: "--domain-inbox",
    purpose:
      "Fast landing pad for unsorted thoughts captured with Ctrl+K before promoting to ideas/ or projects/.",
    example: "inbox/brain-studio-future-ideas.md",
  },
] as const;

const AI_PROMPTS = [
  {
    id: "recall",
    title: "1. Recall Context Before Coding (Antigravity / Codex)",
    prompt:
      "Check my second brain (BRAIN_INDEX.md) for context and working rules on [project name] before we plan.",
  },
  {
    id: "capture",
    title: "2. Save Decisions After a Coding Session (Antigravity / Codex)",
    prompt:
      "Update my second brain in projects/[project-slug].md with the key decisions, build status, and Next Steps from this session, run safety + index checks, and show me the git diff before pushing.",
  },
] as const;

const SHORTCUTS = [
  { keys: "Ctrl + K", action: "Open Search & Quick Capture from any screen" },
  { keys: "Drag / Scroll", action: "Orbit 360° and zoom inside the 3D Knowledge Graph" },
  { keys: "Click Sphere", action: "Fly camera to node and open its Note Inspector" },
  { keys: "Esc", action: "Close the 3D Note Inspector or active dialog" },
] as const;

export function UsageGuide() {
  const { setCommandOpen } = useBrain();
  const [copiedPromptId, setCopiedPromptId] = useState<string | null>(null);

  const handleCopyPrompt = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedPromptId(id);
      setTimeout(() => setCopiedPromptId(null), 1800);
    } catch {
      // Ignore clipboard failures cleanly
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-8 pb-8">
      {/* Header */}
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border)] pb-5">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight text-[var(--fg)]">
            How to Use Brain Studio
          </h1>
          <p className="text-sm text-[var(--muted)]">
            A practical reference for navigating your 3D vault, capturing ideas, and looping with AI tools.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setCommandOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-medium text-[var(--accent-fg)]"
          >
            <Plus className="h-3.5 w-3.5" />
            Quick Capture (Ctrl+K)
          </button>
          <Link
            href="/graph"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs font-medium text-[var(--fg)] hover:border-[var(--accent)]"
          >
            <Network className="h-3.5 w-3.5" />
            3D Graph
          </Link>
          <Link
            href="/projects"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs font-medium text-[var(--fg)] hover:border-[var(--accent)]"
          >
            <KanbanSquare className="h-3.5 w-3.5" />
            Project Board
          </Link>
        </div>
      </header>

      {/* Section 1: 4-Folder Vault Map */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-[var(--fg)]">
          1. Where Everything Lives (4-Folder Vault)
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {FOLDERS.map((folder) => (
            <div
              key={folder.name}
              className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: `var(${folder.cssVar})` }}
                  />
                  <code className="font-mono text-sm font-semibold text-[var(--fg)]">
                    {folder.name}
                  </code>
                </div>
                <span className="rounded bg-[var(--surface-subtle)] px-2 py-0.5 text-xs font-medium text-[var(--muted)]">
                  {folder.badge}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-[var(--muted)]">
                {folder.purpose}
              </p>
              <div className="font-mono text-[11px] text-[var(--muted)]">
                Example: {folder.example}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Section 2: Daily Browser Workflows */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-[var(--fg)]">
          2. Daily Browser Workflows
        </h2>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="space-y-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
            <h3 className="text-sm font-semibold text-[var(--fg)]">
              Explore the 3D Knowledge Graph (<code className="font-mono text-xs">/graph</code>)
            </h3>
            <p className="text-xs leading-relaxed text-[var(--muted)]">
              Drag anywhere to orbit 360° and scroll to zoom. Click any glowing sphere to smoothly fly the camera to it and open the side inspector. Click any <code className="font-mono text-[var(--fg)]">[[wikilink]]</code> pill to jump to a connected note, or press <kbd className="font-mono">Esc</kbd> to step back out.
            </p>
          </div>

          <div className="space-y-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
            <h3 className="text-sm font-semibold text-[var(--fg)]">
              Quick Capture &amp; Inbox Triage (<code className="font-mono text-xs">/inbox</code>)
            </h3>
            <p className="text-xs leading-relaxed text-[var(--muted)]">
              Press <kbd className="font-mono">Ctrl+K</kbd> anytime to search notes or switch to <strong>Quick Capture</strong> and save directly to <code className="font-mono">inbox/</code> or <code className="font-mono">ideas/</code>. Clear your inbox later with <strong>To Idea</strong> or <strong>To Project</strong>.
            </p>
          </div>

          <div className="space-y-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
            <h3 className="text-sm font-semibold text-[var(--fg)]">
              Track Builds on the Project Board (<code className="font-mono text-xs">/projects</code>)
            </h3>
            <p className="text-xs leading-relaxed text-[var(--muted)]">
              Cards are built automatically from YAML frontmatter in <code className="font-mono">projects/*.md</code>. Moving a card with <strong>← / →</strong> updates <code className="font-mono">status:</code> and <code className="font-mono">updated:</code> and commits straight to GitHub.
            </p>
          </div>

          <div className="space-y-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
            <h3 className="text-sm font-semibold text-[var(--fg)]">
              Safe Editing &amp; <code className="font-mono text-xs">409</code> Conflict Recovery
            </h3>
            <p className="text-xs leading-relaxed text-[var(--muted)]">
              Every note save checks the Git file SHA. If your laptop pushed a newer update after you opened a tab, Brain Studio pauses with a <strong>409 Conflict</strong> banner so your unsaved draft is preserved rather than overwritten.
            </p>
          </div>
        </div>
      </section>

      {/* Section 3: AI Assistant Loop */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-[var(--fg)]">
          3. Working With Your AI Tools (The Core Loop)
        </h2>

        <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
          <div className="grid grid-cols-1 gap-4 text-xs md:grid-cols-3">
            <div className="space-y-1">
              <div className="font-semibold text-[var(--fg)]">Antigravity (Local PC)</div>
              <p className="leading-relaxed text-[var(--muted)]">
                Your global <code className="font-mono">second-brain</code> skill reads <code className="font-mono">BRAIN_INDEX.md</code> first, drafts project updates locally, runs safety &amp; index scripts, and waits for your <code className="font-mono">git diff</code> approval before pushing.
              </p>
            </div>
            <div className="space-y-1">
              <div className="font-semibold text-[var(--fg)]">OpenAI Codex</div>
              <p className="leading-relaxed text-[var(--muted)]">
                Point Codex at <code className="font-mono">BRAIN_INDEX.md</code> and <code className="font-mono">AI_PROTOCOL.md</code> in your local <code className="font-mono">second-brain</code> folder so it follows the exact same staged diff-review flow.
              </p>
            </div>
            <div className="space-y-1">
              <div className="font-semibold text-[var(--fg)]">ChatGPT / Google AI Studio</div>
              <p className="leading-relaxed text-[var(--muted)]">
                Open any node in the 3D Graph or Notes view and click <strong>Copy Context Pack</strong> — it bundles your working rules, active note, linked notes, and brain map for instant pasting.
              </p>
            </div>
          </div>

          <div className="space-y-2.5 border-t border-[var(--border)] pt-4">
            <div className="text-xs font-semibold text-[var(--muted)]">
              Copyable Prompts for Antigravity or Codex
            </div>
            {AI_PROMPTS.map((item) => (
              <div
                key={item.id}
                className="flex flex-col justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 sm:flex-row sm:items-center"
              >
                <div className="space-y-0.5 text-xs">
                  <div className="font-medium text-[var(--fg)]">{item.title}</div>
                  <code className="block font-mono text-[11px] text-[var(--muted)]">
                    {item.prompt}
                  </code>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyPrompt(item.id, item.prompt)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--fg)] hover:border-[var(--accent)]"
                >
                  {copiedPromptId === item.id ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[var(--domain-projects)]" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy Prompt
                    </>
                  )}
                </button>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Section 4: Sync, Safety & Shortcuts */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[var(--domain-projects)]" />
            <h2 className="text-sm font-semibold text-[var(--fg)]">
              Sync &amp; Safety Habits
            </h2>
          </div>
          <ul className="space-y-2 text-xs leading-relaxed text-[var(--muted)]">
            <li>
              <strong className="text-[var(--fg)]">Wait ~15s after web edits:</strong> GitHub Actions (<code className="font-mono">Rebuild Brain Index</code>) refreshes <code className="font-mono">BRAIN_INDEX.md</code> and the 3D graph JSON automatically — click <strong>Sync</strong> in the header to pull fresh links.
            </li>
            <li>
              <strong className="text-[var(--fg)]">Pull locally after browser sessions:</strong> Run <code className="font-mono">git pull --ff-only</code> in your local <code className="font-mono">second-brain</code> clone before local pushes.
            </li>
            <li>
              <strong className="text-[var(--fg)]">Zero secrets or PII:</strong> Never write API keys, tokens, <code className="font-mono">.env</code> values, emails, or real student/tester PII into vault notes — <code className="font-mono">scripts/check-safety.mjs</code> blocks them automatically.
            </li>
          </ul>
        </div>

        <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
          <h2 className="text-sm font-semibold text-[var(--fg)]">
            Keyboard &amp; Mouse Shortcuts
          </h2>
          <dl className="space-y-2.5 text-xs">
            {SHORTCUTS.map((row) => (
              <div
                key={row.keys}
                className="flex items-center justify-between gap-3 border-b border-[var(--border)] pb-2 last:border-b-0 last:pb-0"
              >
                <dt className="shrink-0">
                  <kbd className="rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--fg)]">
                    {row.keys}
                  </kbd>
                </dt>
                <dd className="text-right text-[var(--muted)]">{row.action}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
    </div>
  );
}
