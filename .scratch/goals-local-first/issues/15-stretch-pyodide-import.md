# 15 — STRETCH: offline Project creation via Pyodide import

Status: done
Blocked by: 05

## What to build

Spike moving the "PJNZ bytes → Baseline" boundary into the browser (ADR-0003 says it should be possible): load Pyodide in a worker, `micropip` install the pinned pure-Python wheels (`avenir-common`, `avenir-spectrum-common`, `avenir-spectrum-import-pjnz` and their deps), import a PJNZ entirely client-side, produce identical Baseline bytes to the server importer.

- If it works: offer "Create Project offline" when the importer is unreachable (lazy-load Pyodide only then), cache its assets for offline use.
- If a dependency won't load, document exactly which and why, set `Status: ready-for-human`. Don't spend the rest of the weekend here.

## Acceptance criteria

- [x] Node or Playwright test: Pyodide import of SouthAfrica produces Baseline bytes equal (after decode) to the server importer's.
- [x] Download size and import time recorded in `## Comments`.

## Comments

### Agent notes (issue 15)

**Result: it works.** The unmodified server importer code runs in Pyodide and produces a Baseline whose metadata (minus `importedAt`/`importerVersions`) and all ~162 params equal the server's for SouthAfrica.

**Built**
- `packages/pyodide-import`: `createPyodideImporter({loadPyodide, indexURL, readAsset})` (environment-agnostic) plus a Node adapter. `scripts/fetch-assets.mjs` assembles a self-hosted asset dir (gitignored, `packages/pyodide-import/assets`): Pyodide core from the npm package (pinned `pyodide@314.0.8`, Python 3.14), the Pyodide-built wheels (numpy 2.4.6, scipy, pandas 3, pydantic, requests, ujson, cryptography + closure) from the Pyodide CDN (sha256 from `pyodide-lock.json`), pinned pure wheels from `wheels.json` (`avenir-common 0.1.5`, `avenir-spectrum-common 0.1.26`, `avenir-spectrum-import-pjnz 0.1.16`, loguru, openpyxl, et-xmlfile, azure-core, azure-storage-blob, isodate; URLs and sha256 from `uv.lock`), the importer's own Python sources, and `manifest.json`.
- All dependencies resolve: every one is either a Pyodide builtin or in `wheels.json`; wheels are installed from the local FS with `micropip.install.callKwargs('emfs:...', {deps: false})` so no PyPI access is needed at runtime. (Gotcha: `mp.install(x, {deps:false})` silently passes the options as a positional arg and still resolves from PyPI. This hid in the Node test and only showed up in the offline browser test.)
- Server-side refactor so one code path serves both: `services/importer/src/importer/pjnz.py` falls back to `importer/goals_ss.py` (frozen `get_goals_ss()` constants, test checks equality with the native wheel) when `leapfrog_goals` is not importable; `package_versions` moved to `importer/versions.py` (no fastapi import needed in the browser).
- Web: `ProjectList` — when the importer is unreachable (`ImporterUnreachableError`) a "Create Project offline" button appears for the pending file; Pyodide runs in a lazily created module Web Worker (`lib/offlineImport.worker.ts`), reports progress. An optional "Download offline import tools (42 MB)" button prefetches every manifest file; the service worker caches `/pyodide/**` CacheFirst in cache `lf-pyodide` (`matchOptions.ignoreVary`, needed because module-script requests carry `Origin` and vite sends `Vary: Origin`). Pyodide assets are excluded from the precache (`globIgnores`), so nothing is downloaded unless the user asks or needs it. `apps/web/scripts/prepare-pyodide.mjs` (predev/prebuild, never fatal) copies the assets to `public/pyodide` (gitignored).

**Tests**
- `packages/pyodide-import/src/pyodideImport.test.ts` (vitest, Node): SouthAfrica via Pyodide == `fixtures/reference/SouthAfrica.baseline.gz` (server importer output) for metadata and every param; non-PJNZ gives a readable `PjnzImportError`. Builds the assets on first run; skips (not fails) with a warning if that needs the network and there is none.
- `services/importer/tests/test_goals_ss.py`.
- `e2e/offline-import.spec.ts` (production preview, real service worker): download tools, go offline, upload SouthAfrica, importer unreachable -> "Create Project offline" -> Project page -> Run works. `pnpm test` and full `pnpm e2e` (21 tests) pass.

**Measurements (M-series Mac, headless Chromium / Node 24)**
- Download: 42.1 MB uncompressed across 40 files (Pyodide core ~12 MB incl. wasm, numpy/scipy/pandas wheels the bulk); ~34 MB gzip-compressed (tar+gzip -9 of the asset dir; wheels are already zip so they barely shrink).
- Time, Node: Pyodide boot + load packages + install wheels ~2.5 s; SouthAfrica import ~1.9 s. In Chromium with the service-worker cache warm (offline), "Create Project offline" goes from click to the Project page in about 4 s. First-ever download time depends on the network (not measured on a slow link).

**For a human**
- Pyodide 314.x runs Python 3.14 and numpy 2.4.6/pandas 3.0.2, while the server runs Python 3.12 with numpy 2.5.4/pandas 3.1.1; the Baseline still matched exactly for SouthAfrica. Other fixtures are not in the committed reference set (the vitest only checks SouthAfrica); worth a loop over the gitignored fixtures if more assurance is wanted.
- Baseline `importerVersions` from the browser has `leapfrog-goals: null` (the native wheel is not installed there); `importedAt` differs. Neither affects params.
- Pyodide's loader logs to the console (benign). Cache invalidation: bump `pyodide` / `wheels.json` and the manifest changes; old `lf-pyodide` cache entries are not cleaned up (PoC).
