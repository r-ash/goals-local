# 11 — Sync server, share link, offline PWA, display names

Status: ready-for-agent
Blocked by: 06 (can be done before/after 07–10 if they're parked; doesn't depend on editors except for its e2e test, which may use any Edit path available)

## What to build

- Web app connects `automerge-repo` to the sync server via the WebSocket network adapter (URL from env/config, default `ws://localhost:3030`). Works without it (offline) and reconnects automatically.
- **Share link**: a "Share" action showing/copying a URL that opens the Project on another browser (route contains the Project's Automerge URL). Opening a link adds the Project to the local list and fetches Baseline + Project docs.
- Header status indicator: Offline / Syncing / Synced (best effort from network adapter + `navigator.onLine`).
- **Display name**: prompted on first launch, stored locally, editable; used as `editedBy` on Edits.
- **PWA**: vite-plugin-pwa precaches the app shell and the WASM files, so a cold load works offline after first visit. Test against `pnpm build && preview`, not dev server.

## Acceptance criteria

- [ ] Playwright, two browser contexts A and B (separate storage): A creates Project, shares link; B opens it and sees the same Scenarios.
- [ ] Playwright: A goes offline, makes an Edit (or renames a Scenario if editors unavailable), B doesn't see it; A comes online → B sees it within a few seconds.
- [ ] Playwright (built preview): after first load, `setOffline(true)`, reload → app shell + Project load, Run works.
- [ ] Sync server persists docs across restart (integration test).

## Comments
