# DMMJ — personal hub

A Workflowy/Dynalist-style nested outliner for dmmj.app.

**Status: public, local-only.** No accounts and no server storage yet — your
workspace autosaves to your browser's `localStorage` (per device). Auth, Postgres
sync and more hub features (starting with the `me@dmmj.app` inbox) come later.

## Features

- **Pages & folders** — a sidebar tree to organize pages; the first line of a
  page is its title. Folders nest and collapse.
- **Nested bullets** — Enter splits a bullet, Tab/Shift+Tab indent/outdent,
  Alt+↑↓ moves it, collapse with the chevron, zoom into any bullet.
- **Text styling** — bold, italic and underline, inline. Select text and press
  Cmd/Ctrl+B / I / U (or use the phone toolbar). Stored as sanitized HTML.
- **Bullet styling** — per-bullet colors and bullet glyphs
  (● ○ ★ › —) from the palette button on each row.
- **Images** — upload from your device (compressed client-side to fit the
  ~5 MB localStorage quota) or hotlink via https URL. Pasting an image also
  attaches it to the bullet.
- **Notes** — smaller grey text under a bullet (Cmd/Ctrl+J).
- **Done** toggle, search-friendly plain-text exports later.

## Getting started

```sh
npm install
npm run dev
```

Then open http://localhost:3000.

## Deploy

Push to GitHub, import the repo in Vercel, and attach the `dmmj.app` domain.
No environment variables are needed for this local-only build.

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
| Enter | New bullet (splits the line at the caret) |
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

- Everything (pages, images, styling) lives in `localStorage` under
  `dmmj.workspace.v2`. Images are downscaled to ≤1280px JPEG (~200–400 KB each)
  so a handful fit in the ~5 MB quota; if you exceed it, a ⚠ notice appears and
  changes stop persisting until something is deleted.
- The first line of a page is plain text (the title); bullets support
  `<b> <i> <u> <s> <br>` only — everything else is stripped on save.

## Roadmap

- Postgres persistence + auth → sync across devices
- `me@dmmj.app` inbox (Cloudflare Email Routing → webhook)
- Search, export (OPML/Markdown), undo history
- More hub features: reading list, long-form notes…