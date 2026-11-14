# 01 — Scaffold the monorepo

Status: done
Blocked by: none

## What to build

The empty skeleton every later issue builds on (see PRD "Architecture"). `vendor/leapfrog-core/`, `fixtures/pjnz/`, `CONTEXT.md`, `docs/` and `.gitignore` already exist — keep them.

- pnpm workspace (`corepack enable`; pin pnpm via `packageManager`). Root `package.json` scripts: `dev`, `build`, `build:wasm`, `test`, `e2e`, `lint`, `format`.
- `apps/web`: Vite + React + TS (strict) + Tailwind, renders a placeholder "lf-local" page. Vitest configured.
- `apps/sync-server`: Node + TS, starts an `automerge-repo` sync server on port 3030 with NodeFS storage in `./data`. A health endpoint.
- `services/importer`: uv project, Python 3.12, FastAPI app on port 8000 with `GET /health` returning package versions. Pinned deps per PRD. pytest + ruff configured. `pnpm test` runs its pytest via `uv run`.
- `packages/domain`, `packages/model-wasm`: empty TS packages with vitest.
- Playwright at the root with a `webServer` config that starts web + sync-server + importer; one smoke test that loads the web page and checks the importer and sync-server health endpoints.
- `docker-compose.yml` for sync-server + importer.
- `README.md`: prerequisites (Node 24, uv, Docker), how to install, test, run.

## Acceptance criteria

- [ ] From a clean clone: `pnpm install && pnpm test && pnpm e2e` all pass.
- [ ] `pnpm dev` starts web (Vite), sync-server and importer together.
- [ ] Importer `/health` reports the installed versions of `avenir-spectrum-import-pjnz`, `avenir-spectrum-common`, `leapfrog-goals`.
- [ ] `pnpm lint` passes.

## Comments

### Agent notes (issue 01)

- Built the pnpm workspace (pnpm 10.20.0 via corepack), `apps/web` (Vite 8, React 18.3.1, Tailwind 4, vitest+jsdom), `apps/sync-server` (ws + automerge-repo 2.5.6, NodeFS, `/health`), `services/importer` (uv, py3.12, FastAPI, pinned deps, `/health`), empty `packages/domain` and `packages/model-wasm`, root Playwright smoke test (3 tests), docker-compose + Dockerfiles, README.
- Verified: `pnpm install`, `pnpm test`, `pnpm e2e`, `pnpm lint`, `pnpm build`, `pnpm dev` (all three serve) all pass.
- TypeScript pinned to 5.9 (7.x is the native port; avoided), ESLint 9. automerge-repo pinned to 2.5.6 (npm `latest` tag is an alpha).
- Gotcha for later issues: automerge-repo attaches its server adapter to the WebSocketServer only after `repo.storageId()` resolves, so a fast client's join message is dropped. `startSyncServer` awaits that before listening.
- `build:wasm` is a stub that exits 1 until issue 04. `pnpm test` runs with `--workspace-concurrency=1`.
- Docker NOT verified: `docker compose build` timed out pulling base images (DeadlineExceeded) in this environment; `docker compose config` validates. The importer Dockerfile installs uv via pip (ghcr.io is outside the allowed hosts). Human should try `docker compose up --build`.
- Playwright needs `pnpm exec playwright install chromium` once; sync-server e2e storage goes to `./.e2e-data` (gitignored).
