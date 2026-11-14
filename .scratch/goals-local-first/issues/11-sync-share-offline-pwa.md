# 11 — Sync server, share link, offline PWA, display names

Status: done
Blocked by: 06 (can be done before/after 07–10 if they're parked; doesn't depend on editors except for its e2e test, which may use any Edit path available)

## What to build

- Web app connects `automerge-repo` to the sync server via the WebSocket network adapter (URL from env/config, default `ws://localhost:3030`). Works without it (offline) and reconnects automatically.
- **Share link**: a "Share" action showing/copying a URL that opens the Project on another browser (route contains the Project's Automerge URL). Opening a link adds the Project to the local list and fetches Baseline + Project docs.
- Header status indicator: Offline / Syncing / Synced (best effort from network adapter + `navigator.onLine`).
- **Display name**: prompted on first launch, stored locally, editable; used as `editedBy` on Edits.
- **PWA**: vite-plugin-pwa precaches the app shell and the WASM files, so a cold load works offline after first visit. Test against `pnpm build && preview`, not dev server.

## Acceptance criteria

- [x] Playwright, two browser contexts A and B (separate storage): A creates Project, shares link; B opens it and sees the same Scenarios.
- [x] Playwright: A goes offline, makes an Edit (or renames a Scenario if editors unavailable), B doesn't see it; A comes online → B sees it within a few seconds.
- [x] Playwright (built preview): after first load, `setOffline(true)`, reload → app shell + Project load, Run works.
- [x] Sync server persists docs across restart (integration test).

## Comments

### Agent notes (issue 11)

**Built**
- `lib/repo.ts`: Repo = IndexedDB storage + `BrowserWebSocketClientAdapter` (URL `VITE_SYNC_URL`, default `ws://localhost:3030`, reconnect every 2 s). Works with no server.
- `lib/syncStatus.ts` (`SyncMonitor`, shown in header): Offline (no server peer or `navigator.onLine` false) / Syncing / Synced. Synced is best effort: compares each document's heads with the server's acknowledged heads (`getSyncInfo`, via `subscribeToRemotes`) and uses a short settle window after connect/changes. `start()/dispose()` are explicit because React StrictMode mounts effects twice (a constructor-started timer was killed by the first cleanup, leaving the status stuck on Syncing).
- Share: "Share" button on the Project page shows a read-only link (`origin + path + #/project/<doc id>`) and Copy. Opening a link loads Project + Baseline docs through the Repo (stored in IndexedDB) and registers the Project in the local list.
- Display name (`lib/displayName.tsx`): header control prompts on first launch (non-blocking inline form, not a modal, so it never obstructs the app/e2e tests), stored in localStorage, editable ("Change"); used as `editedBy` for Edits (falls back to "Anonymous" until set).
- PWA: `vite-plugin-pwa` (generateSW, autoUpdate, clientsClaim/skipWaiting) precaches js/css/html/wasm/svg incl. the model worker and `lf_goals.wasm`; manifest + `public/icon.svg`. Registered only in production builds. Preview port moved to 4173 (dev stays 5173).
- Added `@automerge/automerge@3.5.0` as a direct web dependency: after adding the websocket adapter, Vite's dependency optimizer could not resolve `@automerge/automerge/slim` (pnpm strictness) and the dev server returned 500s.

**Tests**
- sync-server: persistence across restart (new server on same data dir, new client finds the doc).
- web unit: share link, SyncMonitor offline, display name prompt/store/change.
- Playwright: `sync-share.spec.ts` (two contexts: A shares, B opens and sees Scenarios and gets it in its list; A offline rename is invisible to B until A is back online, then arrives in seconds; status flips Offline/Synced), `pwa-offline.spec.ts` (built preview with real service worker: after first load `setOffline(true)`, cold reload, Project opens, Run draws 41 points). `playwright.config.ts` now builds and serves the preview on :4173 as an extra webServer and has a 120 s per-test timeout.
- Full `pnpm test`, `pnpm lint`, `pnpm e2e` (16 tests) pass.

**For a human**
- Conflict UI is not part of this issue. Concurrent same-series Edits still resolve via Automerge's winner.
- The server is a full relay (`sharePolicy` true): anyone who can reach it and knows a document id can read it; fine for the PoC, no accounts.
- A Project link only works after the sharer has synced it to the server at least once (the page says so).
- Existing tracer-bullet offline test (route replay on the dev server) is kept; pwa-offline.spec.ts is the real service-worker version.
