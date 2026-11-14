# 01 — Scaffold the monorepo

Status: ready-for-agent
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
