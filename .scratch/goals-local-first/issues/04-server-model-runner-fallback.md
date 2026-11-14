# 04 — FALLBACK ONLY: server-side ModelRunner

Status: wontfix
Blocked by: 03 being parked (`ready-for-human`). **If issue 03 is done, skip this issue: set `Status: wontfix` with comment "WASM succeeded".**

## What to build

Only so that later slices can proceed when WASM failed (ADR-0001 fallback, agreed with the user).

- `POST /run` on the importer service: accepts Scenario params (Baseline bytes + Edits applied client-side, or Baseline bytes + an Edit list — your choice; document it) and returns the Indicator-relevant raw outputs using native `leapfrog-goals==1.0.7`.
- `ServerModelRunner` in `apps/web` implementing the same `ModelRunner` interface; selected automatically when the WASM runner is unavailable. UI must say "Running the model needs a connection" when offline.
- Append to `docs/adr/0001-…md` a short "Status: fallback in use" note explaining that WASM is parked and why (link issue 03).

## Acceptance criteria

- [ ] pytest for `/run` on SouthAfrica matches `fixtures/reference/SouthAfrica.json.gz`.
- [ ] Web app can obtain Results through `ServerModelRunner` (unit test with a mocked fetch + one Playwright test against the real service).

## Comments

Skipped by the run: WASM (issue 03) succeeded.
