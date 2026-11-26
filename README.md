# DMMJ — personal hub

First piece: a Workflowy/Dynalist-style nested outliner, built for dmmj.app.

**Status: public, local-only.** No accounts and no server storage yet — your
outline autosaves to your browser's `localStorage` (per device). Auth, Postgres
sync and more hub features (starting with the `me@dmmj.app` inbox) come later.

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
  floating toolbar (new bullet, indent/outdent, move, done) because phone
  keyboards don't have Tab or Alt keys.
- If you later want a real App Store app: wrap this same Next.js app with
  **Capacitor**, or build an Expo app against the same backend API once the
  persistence moves to Postgres. No need to change the web stack now.

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| Enter | New bullet (splits the line at the caret) |
| Tab / Shift+Tab | Indent / outdent |
| Backspace (empty bullet) | Delete bullet |
| Backspace (line start) | Merge into previous bullet |
| Alt+↑ / Alt+↓ | Move bullet up / down |
| Cmd/Ctrl+Enter | Toggle done |
| Cmd/Ctrl+J | Add or focus a note (the grey sub-text) |
| Esc (in note) | Back to bullet text |
| Esc (zoomed) | Zoom out |
| ↑ / ↓ | Move caret between visible bullets |

## Roadmap

- Postgres persistence + auth → sync across devices
- `me@dmmj.app` inbox (Cloudflare Email Routing → webhook)
- Search, export (OPML/Markdown), undo history
- More hub features: reading list, long-form notes…