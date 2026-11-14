# Weekend run summary

All 16 issues are resolved: 15 done, 1 (04) wontfix because WASM worked. Nothing is parked or skipped.

## Status

| Issue | Title | Result | Commit |
| --- | --- | --- | --- |
| 01 | Scaffold the monorepo | done | 48200a2 |
| 02 | Importer: PJNZ to Baseline, native reference outputs | done | e7dc89a |
| 03 | Goals model in WebAssembly, native parity | done | 0bbd0ed |
| 04 | Server model-runner fallback | wontfix (WASM succeeded) | fdb6a3a |
| 05 | Tracer bullet: upload PJNZ, Project, Run, chart | done | f086359 |
| 06 | Results, five Indicators, Out of date, Results cache | done | edf1c87 |
| 07 | Scenarios: manage, overlay, Reference, Impact | done | 659f527 |
| 08 | PrEP coverage editor + shared Edit machinery | done | 4a2c7e0 |
| 09 | PrEP product mix editor | done | 1683bfe |
| 10 | ART coverage editor | done | bf77f1a |
| 11 | Sync server, share link, offline PWA, display names | done | b0f1947 |
| 12 | Conflicts: detect, show, adopt other version | done | 6353705 |
| 13 | Project file export / import-with-merge | done | b943c74 |
| 14 | Download Results as CSV | done | d3113d1 |
| 15 | STRETCH: offline Project creation via Pyodide | done | 6795b67 |
| 16 | STRETCH: export a Scenario as PJNZ | done | 195f6de |

## How to run

Prerequisites: Node 24 + corepack, uv, Docker (only for `pnpm build:wasm`), Playwright browser.

```sh
cd ~/projects/learning/lf-local
corepack enable
pnpm install
(cd services/importer && uv sync)
pnpm exec playwright install chromium   # once, for e2e
pnpm test                                # verified at summary time
pnpm dev                                 # web :5173, sync-server :3030, importer :8000
```

Verified just now: `pnpm install` (lockfile up to date) and `pnpm test` exit 0 (domain 3, model-wasm 77 incl. parity, importer 34 pytest, plus pyodide-import 12, sync-server 2, web 49 tests). The web test log shows a harmless jsdom "Not implemented: navigation" message. `pnpm e2e` (23 tests) and `pnpm lint` were reported passing by the issue runs; not re-run here.

Other: `pnpm build` then `pnpm --filter @lf-local/web preview` serves the PWA build on :4173 (service worker only exists in production builds). `pnpm build:wasm` rebuilds WASM via Docker (~40 s).

## Demo script

1. `pnpm dev`, open http://localhost:5173.
2. Upload `fixtures/pjnz/SouthAfrica.PJNZ` (committed; Ethiopia is the richer demo fixture but gitignored, use it if present). A Project is created and opens.
3. Click Run on "Baseline scenario": five Indicator charts appear.
4. Duplicate the Scenario. In the copy open the PrEP coverage editor, pick a female heterosexual risk group (e.g. medium-risk), scale coverage up to ~60% by 2030, Save. Optionally set the product mix (issue 09; mix switch from oral daily to 50% injectable raised averted infections from 74,041 to 114,450 in the e2e).
5. Run the copy (or "Run all out-of-date"). Charts overlay; the Impact table shows infections and AIDS deaths averted vs the Reference Scenario (2026-2030 and 2026-final).
6. ART editor: lower female ART coverage to see people on ART fall and AIDS deaths rise.
7. Offline: in browser devtools set the network to Offline (or stop the sync server). Header shows Offline; edit, Run still work. Reload works too if using the preview build (:4173).
8. Sync: click Share, copy the link. Open it in a second browser profile/context. Both see the Project. Go offline in A, rename/edit; B does not see it until A reconnects, then it syncs (status Syncing then Synced).
9. Conflict: with both offline (or A offline), edit the SAME series (e.g. same PrEP coverage series) differently in A and B, reconnect. A "Conflicts (n)" badge appears; open the series to see kept vs other version and click "Use this version" or "Keep current". Edits to different series merge silently.
10. Extras: "Download CSV" (Results + Impact), "Download Project file" / "Open Project file" (.lfproj, merge), "Download as PJNZ" per Scenario (online, pick the original PJNZ again), "Create Project offline" when the importer is unreachable (optionally download 42 MB offline import tools first).

## Parked / skipped

Nothing parked. Things a human should do:
- Run `docker compose up --build`: Docker image builds were never verified (base image pulls timed out in the sandbox; the importer Dockerfile installs uv via pip because ghcr.io was blocked).
- Optionally loop the Pyodide-vs-server parity check over all fixtures (only SouthAfrica has a committed reference).

## Decisions and deviations

- WASM works (Emscripten 4.0.10, nanobind shim so leapfrog's Python adapters compile unchanged, no vendored file patched), so the server runner fallback (04) was not built.
- automerge-repo pinned to 2.5.6 (npm `latest` is alpha). TypeScript 5.9, not 7.x. Vite 8 with `vite-plugin-wasm` only (top-level-await plugin incompatible).
- Routing is HashRouter (`/#/project/<id>`). Results live in IndexedDB, never in Automerge docs; Out of date is a hash of Baseline id + Edits.
- Issue 02 said `GET /import`; implemented as `POST /import` (GET returns 405).
- Revert vs concurrent Edit on the same series: the Edit wins, no Conflict raised (Automerge favours set over delete); documented and unit-tested.
- Share links work only after the sharer has synced once; anyone with the id can read (PoC level).
- PJNZ export patches the original PJNZ rather than using the published export package (which would drop PrEP data). Original PJNZ is not stored in the Project; user re-picks it at export. Series without rows in the file are skipped and listed in the UI.
- A wrong-length `art_cov` Edit throws in `applyEdits` (changed the issue 06 e2e accordingly).
- CSV has `#` comment header lines (use `comment='#'` in pandas); Impact CSV is exported even for out-of-date Results, flagged in `out_of_date`.
- Offline e2e in issue 05 was a route-replay simulation; the real service worker offline test arrived in issue 11.

## Measurements

- WASM Goals run: about 22 ms in Node and in the browser worker (24 ms round trip).
- Native parity: all 8 fixtures within rel 1e-9 / abs 1e-9; worst relative difference 1.8e-11 (not bit-exact).
- `pnpm build:wasm`: about 40 s.
- Bundles (apps/web/dist, 51 MB total including the Pyodide asset directory if fetched): `index` JS 937 KB, `automerge_wasm` 3.6 MB, `lf_goals.wasm` 791 KB, CSS 13 KB.
- Offline import tools: 42.1 MB uncompressed, about 34 MB gzip; opt-in download, not precached. Pyodide setup about 2.5 s + import about 1.9 s in Node; about 4 s click-to-Project in Chromium with warm cache. First download on a slow link not measured.

## Known gaps

- Baseline PrEP product mix for female high-risk heterosexual is all zeros in all 8 fixtures, so Baseline PrEP does nothing until a mix is edited. Likely caused by an importer bug: `import_MethodMix` in pinned `avenir-spectrum-import-pjnz` 0.1.16 reads rows shifted by one for all but the first male risk group (not fixed; see issue 16 comments). Mix round-trips through PJNZ import only for male low/risk-high.
- The model appears to ignore PrEP inputs for MSM low/medium/high and MSM-IDU groups.
- Native `run_goals` segfaults (exit 139) if output years are outside the projection range; the app validates years first.
- Pyodide runs Python 3.14/numpy 2.4.6/pandas 3.0.2 vs server 3.12/2.5.4/3.1.1; parity checked on SouthAfrica only.
- "Synced" status is best-effort. Gzip Baseline over Vite dev gets auto-decompressed (`Content-Encoding`), so fetchers must tolerate that.
- `window.__lfTest.addEdit` is a dev-only test hook.
- No sync-server auth, no per-Project access control, no Docker verification, only PrEP and ART editors (other inputs display-only/unedited).
