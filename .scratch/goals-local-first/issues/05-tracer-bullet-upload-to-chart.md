# 05 — Tracer bullet: upload PJNZ → local Project → Run → incidence chart

Status: done
Blocked by: 03 or 04

## What to build

The thinnest end-to-end path, local-first from day one.

- `automerge-repo` in the web app with IndexedDB storage (no network adapter yet is fine; issue 11 adds sync).
- Project list page: "New Project from PJNZ" (upload → importer `/import` → create Baseline doc + Project doc with one Scenario named e.g. "Baseline scenario" — check `CONTEXT.md`: the first Scenario has no Edits; don't call it "Baseline"); list of local Projects (keep an index doc or a local registry of Project URLs); open a Project.
- Project page: shows Project name, Goals base year, years; a **Run** button for the first Scenario; one Recharts line chart of **Incidence 15–49** for 2010–final year.
- Routing (e.g. React Router) with the Project's Automerge URL in the route.
- Domain functions: Baseline decode → params; apply Scenario (no Edits yet) → params; Indicators from raw outputs.

## Acceptance criteria

- [ ] Playwright: upload `fixtures/pjnz/SouthAfrica.PJNZ` → Project appears in list → open → Run → chart renders with points for 2010–2050.
- [ ] Playwright: reload the page → Project still listed and openable (IndexedDB persistence).
- [ ] Playwright: after creating the Project, `context.setOffline(true)`, reload → Project opens and Run still works (if WASM runner; skip with a clear reason if fallback runner).
- [ ] Unit tests for the domain functions used.
- [ ] Upload error (non-PJNZ) shows a readable message.

## Comments

### Agent notes (issue 05)

**Built**
- `packages/domain/src/project.ts`: `ProjectDoc`/`BaselineDoc`/`Scenario`/`Edit` types, `newProjectDoc` (one Scenario named "Baseline scenario", no Edits, is the Reference Scenario), `defaultProjectName`, `applyScenario` (returns Baseline params; Edits applied from issue 08). Unit tests in `project.test.ts`.
- Web app: `lib/projects.ts` (importer upload, `createProject` writes an immutable Baseline doc holding the gzipped bytes + a Project doc; Project URLs registered in a localStorage registry `lf-local:projects`; the Project doc also copies the Baseline metadata so lists do not decode the Baseline), `lib/runner.tsx` (`ModelRunner` context, default = lazy WASM worker runner), `pages/ProjectList.tsx`, `pages/ProjectPage.tsx`, `components/IncidenceChart.tsx` (Recharts, 2010..final year, Goals base-year marker, one line per Scenario with results), `lib/chartData.ts`.
- Routing is `HashRouter`, `/#/project/<automerge document id>` (works from static hosting / offline shell without server rewrites).
- Repo uses `IndexedDBStorageAdapter('lf-local')`; no network adapter yet (issue 11).
- Results are held in React state only (never stored; ADR-0001). Out-of-date tracking is not built yet.

**Decisions / things to know**
- Vite 8 + `vite-plugin-wasm` is enough for `@automerge/automerge`; `vite-plugin-top-level-await` is incompatible with Vite 8 (needs `rollup`), so it is not used and `build.target` is `esnext`. A deprecation warning about `optimizeDeps.esbuildOptions` shows from Vite; harmless.
- The web bundle is ~870 kB (Recharts + Automerge WASM inlined); no code-splitting yet.
- **Offline e2e**: there is no service worker/PWA app shell until issue 12, so a true offline reload cannot work against the Vite dev server. The Playwright test records the dev-server GET responses (incl. the model worker and WASM) while online, then `context.setOffline(true)` and replays them with `context.route` (fulfil happens before the network), reloads, opens the Project from IndexedDB and Runs. The importer/sync server are unreachable at that point. Pitfall found: cached `vary` header contained a newline, which makes `route.fulfill` silently abort the navigation - only `content-type` is replayed. Issue 12 should replace this simulation with the real service-worker shell.
- The smoke e2e now looks for the header link "lf-local" (header is no longer an h1).
- Upload error: importer 422 detail is shown ("This file could not be imported: ..."); unreachable importer says creating a Project needs an internet connection. Covered by unit tests and a Playwright test (uploads `package.json`).

**Tests**: vitest (domain, web: importPjnz error cases, createProject, App list/open/Run with mock runner, chartData) and Playwright `e2e/tracer-bullet.spec.ts` (upload -> open -> Run -> 41 points; reload persistence; offline reload + Run; non-PJNZ error). Full `pnpm test`, `pnpm e2e`, `pnpm lint` pass.
