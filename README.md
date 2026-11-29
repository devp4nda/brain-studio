# Brain Studio

Visual web interface for reading, organizing, and committing updates to the private `devp4nda/second-brain` Markdown vault.

## Honest Status

- **Tested prototype (local & unit-verified):** TypeScript, ESLint, unit tests, Next.js production build, and live local-vault preview (`BRAIN_LOCAL_VAULT_PATH`) verified locally.
- **Pending user setup for online deployment:** Creating the GitHub OAuth App credentials and deploying on Vercel with production environment variables (`GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `SESSION_SECRET`).

## Features

- **Allowlisted GitHub OAuth (`devp4nda` only):** Token stays server-side in an AES-256-GCM encrypted `HttpOnly` cookie and is never exposed to browser JavaScript.
- **Interactive Knowledge Graph (`/graph`):** Explore `core/`, `projects/`, `ideas/`, and `inbox/` notes connected via `[[wikilinks]]` and optional shared tags, with domain filtering and live backlink inspection.
- **Visual Project Board (`/projects`):** Kanban columns (`Idea`, `Prototype`, `Active`, `Paused`, `Archived`) built from `projects/*.md` YAML frontmatter; moving a card updates frontmatter and commits straight to GitHub.
- **Markdown Reader / Editor & Conflict Guard (`/notes/[...slug]`):** Live Markdown JSX preview, clickable `[[wikilinks]]`, Backlinks panel, **1-click Copy Context Pack**, and SHA-checked commits (`409 Conflict` recovery protects stale browser edits against local AI pushes).
- **Inbox Triage (`/inbox`) & Quick Capture (`Ctrl+K`):** Capture notes fast and promote them cleanly into `ideas/` or `projects/`.
- **IndexedDB Browser Cache:** Fast offline-resilient reads keyed by repository `headSha` and note `sha`.

## Stack

- **Framework:** Next.js (App Router), React, TypeScript, Tailwind CSS v4
- **Testing:** Vitest
- **Storage Backend:** GitHub REST API against `devp4nda/second-brain` (with dev-only local filesystem adapter)

## Setup & Running Locally

### Option A: Preview against your local `second-brain` clone (No OAuth required in dev)

```powershell
npm install
$env:BRAIN_LOCAL_VAULT_PATH="C:\Users\USER\.gemini\antigravity\scratch\second-brain"
npm run dev
```

Open `http://localhost:3000`.

### Option B: Full GitHub OAuth + Vercel Deployment

1. Create a GitHub OAuth App under **GitHub -> Settings -> Developer settings -> OAuth Apps**:
   - **Local callback:** `http://localhost:3000/api/auth/callback`
   - **Production callback (Vercel):** `https://<your-app>.vercel.app/api/auth/callback`
2. Copy `.env.example` to `.env.local` for local OAuth testing (or add the variables in **Vercel -> Project Settings -> Environment Variables**):
   - `GITHUB_CLIENT_ID`
   - `GITHUB_CLIENT_SECRET`
   - `GITHUB_ALLOWED_LOGIN=devp4nda`
   - `BRAIN_REPO_OWNER=devp4nda`
   - `BRAIN_REPO_NAME=second-brain`
   - `BRAIN_REPO_BRANCH=main`
   - `SESSION_SECRET` (32+ random bytes hex string)
3. Deploy `devp4nda/brain-studio` on Vercel (automatically detects Next.js).

## Verification Commands

```powershell
npm run typecheck
npm run lint
npm test
npm run build
```
