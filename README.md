# DMMJ — personal hub

A Workflowy/Dynalist-style nested outliner for dmmj.app.

**Status: Neon-backed, local-first.** The workspace still autosaves to your
browser's `localStorage`, and when you sign in (Neon Auth) it also syncs to
Lakebase Postgres on Neon — live across devices via Neon Realtime, with
images in branch Object Storage and an AI Gateway summarizer. Signed out,
the app behaves exactly like the old local-only build.

## Features

- **Pages & folders** — a sidebar tree to organize pages; the first line of a
  page is its title. Folders nest and collapse.
- **Nested bullets** — Enter splits a bullet, Tab/Shift+Tab indent/outdent,
  Alt+↑↓ moves it, collapse with the chevron, zoom into any bullet.
- **Text blocks & headlines** — pages aren't only bullets: type `/text` for a
  plain paragraph or `/h1`–`/h3` for headline sizes (switch block type and
  size from the palette popover or the phone toolbar's Type/List button).
  Enter inside a paragraph creates another paragraph, and typing `- ` at the
  start of any line turns it into a bullet (the prefix is stripped), while
  Enter on an empty bullet turns it back into a paragraph.
- **Text styling** — bold, italic and underline, inline. Select text and press
  Cmd/Ctrl+B / I / U (or use the phone toolbar). Stored as sanitized HTML.
- **Bullet styling** — per-bullet colors and bullet glyphs
  (● ○ ★ › —) from the palette button on each row.
- **Images** — upload from your device (compressed client-side). Signed in,
  they land in the branch's `uploads` bucket and render on every device;
  signed out they stay inline data URLs. Pasting an image also attaches it.
- **Notes** — smaller grey text under a bullet (Cmd/Ctrl+J).
- **Stable caret** — autocorrect/IME markup that the sanitizer strips no
  longer resets the caret to the start of the line while typing, and active
  IME composition is never interrupted by a DOM rewrite. Bullets also draw
  their own terminal-style flashing caret (the 1px native one is hidden),
  so the typing point is always easy to see.
- **AI summarize** — type `/ai` in a bullet: the page's outline goes through the
  Neon AI Gateway and the summary lands as a nested bullet.
- **Brain Dump** — tap **Brain Dump** in the header (desktop) or the floating
  mic button (phones) and just talk. The voice
  note is recorded in the browser (webm/opus, mp4 on iOS), sent to
  `POST /api/brain-dump`, transcribed through OpenRouter's speech-to-text
  endpoint, and reorganized by a chat model into clean nested bullets that
  are appended straight to the end of the current page — just what you said,
  nothing else. Recordings auto-stop after 4 minutes;
  needs sign-in and the OpenRouter key below.
- **Accounts & sync** — sign in at `/auth/sign-in` (or from the Neon header
  button) to sync the workspace to your account, live across devices via
  Neon Realtime; signed out, the app stays local-only.
- **Done** toggle, search-friendly plain-text exports later.

## Getting started

```sh
npm install
neon env pull        # writes the branch env vars into .env.local
npm run dev
```

Then open http://localhost:3000. (No env vars? The app degrades to the
local-only outliner automatically.)

## Neon backend

Everything is declared in [`neon.ts`](neon.ts) and provisioned on the linked
branch (`production` of `dawn-mud-57279622`) with `neon deploy`. Six services
are wired into the app:

| Service | What the app uses it for |
| --- | --- |
| **Postgres** (Lakebase) | `workspaces` table — one row per user, `jsonb` workspace, `updated_at` (schema auto-ensured on first use) |
| **Auth** (Managed Better Auth) | email/password sign-in/sign-up via `@neon/auth`; the app's routes verify the session JWT against the branch JWKS (`jose`) |
| **Object Storage** | `uploads` bucket (`public_read`): image uploads via `POST /api/uploads`, keyed `<userId>/<uuid>.jpg` |
| **Functions** | the `hello` function (`hello.ts`) — called from `GET /api/neon-status` for reachability |
| **AI Gateway** | `POST /api/ai` → chat completions on the branch gateway host; model picked from the live `/v1/models` catalog |
| **Realtime** | a sealed live query on the workspace row — `POST /api/workspace/live` seals; the browser subscribes and adopts changes from other devices |

Notes:

- **Brain Dump's OpenRouter key** (`.env.local`): `AI_API_BASE_URL`
  (default `https://openrouter.ai/api/v1`) and `AI_API_KEY`. Model choice is
  resolved from the live `/models` catalog: a speech-to-text model from
  `/models?output_modalities=transcription` (preferring
  `openai/gpt-4o-mini-transcribe`, then Whisper), and a chat model for the
  structuring pass (preferring `openai/gpt-5-mini`, then
  `google/gemini-2.5-flash`). For Vercel deploys, set both vars as secrets in
  the project — Brain Dump 503s with `AI_NOT_CONFIGURED` without them.

- **AI Gateway credits**: requests return `403 AI_GATEWAY_NO_MODEL` until the
  Neon organization has prepaid AI Gateway credits (Billing page). Buy
  credits and `/ai` starts working with no code change.
- **Trusted domains**: `http://localhost:3000` is registered (`neon neon-auth
domain list`). When you deploy to a real origin, add it, and add the origin to
  `preview.realtime.allowedOrigins` in `neon.ts` too.
- **Bucket ACLs**: `neon deploy` creates buckets but does not change an
  existing bucket's access level — set it with
  `neon bucket create <name> --access-level public_read`.
- **Why the vanilla auth client?** `@neon/auth`'s Next integration
  (`@neon/auth/next/server`) requires Next >= 16; this app is on Next 15, so
  the browser client talks to Managed Auth directly (cross-origin, trusted
  domain) and signs API requests with its JWT instead of cookies.

### Verify it end to end

```sh
npm run neon:e2e     # boots `next start` on :3100 and exercises every service
```

The run signs up a throwaway user, syncs a workspace through Postgres,
watches a second subscriber see the change over Realtime, uploads + publicly
reads an image, calls the `hello` function, and checks the AI Gateway's
account state. (Needs `ws` for the direct subscription — installed as a dev
peer.)

## Deploy

Deployed on **Vercel** (Pro): the `dmjlifes-projects/dmmj` project is linked to
this directory and to the [`dmjlife/dmmj`](https://github.com/dmjlife/dmmj)
GitHub repo — pushes to `main` auto-deploy. Current production URL:
<https://dmmj.vercel.app> (attach the `dmmj.app` domain in the Vercel project
settings, then register it as a Neon trusted domain and a Realtime origin too).

- [`vercel.json`](vercel.json) pins the install command to
  `npm install --legacy-peer-deps`: `@neon/auth`'s Next integration peer-wants
  Next ≥ 16 while this app is on 15, so a plain `npm install` fails to resolve.
- The 15 Neon env vars are set on Vercel for **Production** and **Preview** as
  secrets — re-sync them after a `neon env pull` (e.g. a rotated credential)
  with `node scripts/vercel-env-push.mjs`.
- Cross-origin config lives on the Neon side: `neon neon-auth domain list`
  (trusted sign-in origins) and `preview.realtime.allowedOrigins` in
  [`neon.ts`](neon.ts) — both currently allow `http://localhost:3000` and
  `https://dmmj.vercel.app`; apply changes with
  `neon deploy --update-existing`.
- Verify a deployment end to end:
  `E2E_BASE=https://dmmj.vercel.app npm run neon:e2e`.

## iPhone / mobile

- The app is a mobile-first **PWA**: on iOS, tap Share → *Add to Home Screen*
  to install it as a full-screen app with its own icon.
- All inputs are 16px+ so iOS doesn't force-zoom on focus, and there's a
  floating toolbar (B / I / U, new bullet, indent/outdent, move, done) because
  phone keyboards don't have Tab or Alt keys.
- If you later want a real App Store app: wrap this same Next.js app with
  **Capacitor**, or build an Expo app against the same backend API once
  persistence moves to Postgres. No need to change the web stack now.

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| Enter | New bullet (splits the line at the caret; on an empty bullet, turns it into a text block) |
| Shift+Enter | Line break inside a bullet |
| Tab / Shift+Tab | Indent / outdent |
| Backspace (empty bullet) | Delete bullet |
| Backspace (line start) | Merge into previous bullet |
| Alt+↑ / Alt+↓ | Move bullet up / down |
| Cmd/Ctrl+B / I / U | Bold / italic / underline |
| Cmd/Ctrl+Enter | Toggle done |
| Cmd/Ctrl+J | Add or focus a note (the grey sub-text) |
| Esc (in note) | Back to bullet text |
| Esc (zoomed) | Zoom out |
| ↑ / ↓ | Move caret between visible bullets |

## Storage notes

- Local-first: `localStorage` under `dmmj.workspace.v2` (plus `dmmj.savedAt`,
  the local clock used for first-load reconciliation with the server).
  Images are downscaled to ≤1280px JPEG (~200–400 KB each) so a handful fit in
  the ~5 MB quota; if you exceed it, a ⚠ notice appears and changes stop
  persisting locally until something is deleted.
- Signed in, the whole workspace also syncs to Postgres (last write wins per
  device): local edits push after ~0.8 s of quiet, and a Realtime live query
  adopts newer rows written from your other devices.
- The first line of a page is plain text (the title); bullets support
  `<b> <i> <u> <s> <br>` only — everything else is stripped on save.

## Roadmap

- ~~Postgres persistence + auth → sync across devices~~ (shipped via Neon)
- `me@dmmj.app` inbox (Cloudflare Email Routing → webhook → a Neon Function)
- Search, export (OPML/Markdown), undo history
- More hub features: reading list, long-form notes…