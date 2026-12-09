# lf-local

Local-first proof of concept for exploring HIV intervention Scenarios with the Goals model.
See `CONTEXT.md` (glossary), `docs/adr/` (decisions) and `.scratch/goals-local-first/PRD.md`.

## Prerequisites

- Node 24 with corepack (`corepack enable`; pnpm is pinned via `packageManager`)
- [uv](https://docs.astral.sh/uv/) (Python 3.12 is fetched by uv)
- Docker (for `docker compose` and `pnpm build:wasm`; the build pulls `emscripten/emsdk` from Docker Hub)

## Install

```sh
corepack enable
pnpm install
(cd services/importer && uv sync)
pnpm exec playwright install chromium   # once, for e2e
```

## Everyday commands

| Command           | What it does                                                              |
| ----------------- | ------------------------------------------------------------------------- |
| `pnpm dev`        | web (http://localhost:5173), sync-server (:3030), importer (:8000) at once |
| `pnpm offline`    | production build + preview (http://localhost:4173, service worker on), sync-server, importer: use this to test offline and offline Project creation |
| `pnpm test`       | all unit tests: vitest in every package + importer pytest (via `uv run`)  |
| `pnpm e2e`        | Playwright; starts web + sync-server + importer itself (reuses running)   |
| `pnpm lint`       | eslint, prettier, tsc typecheck, ruff                                     |
| `pnpm format`     | prettier --write                                                          |
| `pnpm build`      | build web and TS packages                                                 |
| `pnpm build:wasm` | build the Goals model to WASM (Docker; ~40 s) into `packages/model-wasm/build/` |

Sync, sharing and offline: the web app syncs with the sync-server over WebSocket (`VITE_SYNC_URL`,
default `ws://localhost:3030`) and works without it. "Share" gives a link (`/#/project/<id>`) that
opens the Project for another Collaborator. The PWA service worker exists only in production builds:
`pnpm offline` serves one on http://localhost:4173 together with the sync-server and importer
(`pnpm e2e` does this itself). To simulate losing the connection, stop the sync-server rather than
using DevTools throttling (which does not close an open WebSocket).

Health endpoints: `GET :3030/health` (sync-server), `GET :8000/health` (importer, reports the
installed `avenir-spectrum-import-pjnz`, `avenir-spectrum-common`, `leapfrog-goals` versions).

## Using the app

- **Projects page:** "Import PJNZ" (or drop a file) creates a Project (on this device if the
  importer is unreachable); "Open Project file" merges a `.lfproj`.
- **Project page:** the left sidebar lists Scenarios (Run, and a `⋯` menu for the rest). Tabs: Inputs
  (PrEP coverage, PrEP product mix, ART coverage) and Results.
- **Drag chart** (PrEP and ART coverage): drag a free point up or down to reshape the series, and
  lock years to hold them (padlock row, right-click, long-press, or `L`). History years are
  always locked. Your locks stay on this device. Arrow keys nudge a focused point.
- **History:** the clock icon in the header opens a view-only list of what changed, when and who did
  it. Each device gets a generated name such as `wandering_wombat`; click it in the header to
  change it. Times come from each Collaborator's device.

## Screenshots for review

`LF_SCREENSHOTS=1 pnpm exec playwright test e2e/final-screenshots.spec.ts` writes
`.scratch/history-ui-chart-editor/screenshots/final-*.png` (1440x900 and 1024x768). Other specs also
write their own screenshots when `LF_SCREENSHOTS` is set.

## Importer and reference outputs

`POST http://localhost:8000/import` (multipart field `file`) turns a Goals PJNZ into a gzipped
Baseline (`application/octet-stream`; metadata also in the `X-Baseline-Metadata` header). The
format is defined in `packages/domain/src/baseline.ts` and mirrored in
`services/importer/src/importer/baseline.py`.

```sh
cd services/importer
uv run python -m importer.reference   # regenerate fixtures/reference/*.json.gz (native model)
uv run python -m importer.demo        # demo-fixture survey, see fixtures/README.md
uv run python -m tests.golden         # regenerate the cross-language golden Baseline (rarely)
```

## Offline Project creation (Pyodide)

If the importer service is unreachable, importing a PJNZ runs on the device instead: the same
Python importer code runs in the browser via Pyodide (`packages/pyodide-import`). The ~20 MB of
assets (Pyodide, numpy, pydantic, the pinned Avenir wheels installed without their unused
dependencies) are not committed. They are assembled by
`node packages/pyodide-import/scripts/fetch-assets.mjs` (run automatically by `pnpm dev`/`pnpm build`
and the Pyodide vitest; needs the network once) and served from `/pyodide/`. Production builds
cache them in the background on first visit (skipped when the browser asks to save data), and
refresh the cache when a deployment changes them (`manifest.json` lists each file's sha256); after
that Projects can be created with no connection.

## Docker

`docker compose up --build` runs sync-server and importer (web is served by `pnpm dev`).

## Azure demo

`infra/deploy.sh` deploys everything to Azure (Static Web App + two Container Apps, Bicep in
`infra/main.bicep`). See `infra/README.md`.

## Layout

```
apps/web            React + TS + Vite + Tailwind
apps/sync-server    automerge-repo relay (Node), storage in ./data
services/importer   FastAPI PJNZ importer (uv)
packages/domain     shared pure TS logic
packages/model-wasm Goals model as WASM + wrapper
packages/pyodide-import  PJNZ -> Baseline in the browser (Pyodide), optional
vendor/leapfrog-core vendored C++ model (see vendor/VENDORED.md)
fixtures/pjnz       sample PJNZ files
infra               Azure demo deployment (Bicep + deploy.sh)
```
