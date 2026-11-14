# 06 — Results: five Indicators, Run, Out of date, local Results cache

Status: done
Blocked by: 05

## What to build

- Results section with five charts: New infections, Incidence 15–49 (per 1,000), Prevalence 15–49 (%), Number on ART, AIDS deaths. x-axis 2010–final year; vertical marker at the Goals base year labelled; sensible number formatting.
- Explicit **Run** per Scenario (and "Run all out-of-date").
- **Out of date**: a Scenario's Results are out of date when the hash of its inputs (Baseline id + its Edits) differs from the hash its Results were computed from. Show it clearly on the charts/legend and next to the Run button.
- **Local Results cache**: last Results per Scenario cached in IndexedDB (not in any Automerge doc — ADR-0001), keyed by input hash, so reopening a Project shows the last Results immediately (and Out of date if inputs changed).
- Running doesn't block the UI (worker); show a running state.

## Acceptance criteria

- [ ] Playwright: Run → five charts render; reload → charts render from cache without Run.
- [ ] Unit tests: input hash is stable for equal inputs and changes when an Edit changes; Out-of-date derivation.
- [ ] Playwright (can use a test-only hook to add an Edit until editors exist): after an Edit, Results show Out of date; Run clears it.
- [ ] No Results data appears in any Automerge document (unit/integration test).

## Comments

### Agent notes (issue 06)

**Built**
- `packages/domain/src/results.ts`: `inputHash(baselineId, scenario)` (cyrb53 over a canonical string of Baseline doc URL + Edits sorted by Input series key, values only - editor name/time do not affect it) and `resultsStatus(currentHash, resultsHash)` -> `none | current | out-of-date`. Unit tests in `results.test.ts`.
- Web: `lib/resultsCache.tsx` (IndexedDB DB `lf-local-results`, one record per project|scenario holding input hash + Indicators; best-effort, failures degrade to "no cache"; context-injectable so tests use a memory cache), `lib/indicatorDefs.ts`, `components/IndicatorChart.tsx` (replaces `IncidenceChart`; five charts in a 2-column grid, 2010..final year, labelled Goals base year marker, number formatting, consistent per-Scenario colour by Scenario order, Out-of-date Scenarios drawn dashed/faded and labelled "(out of date)" in the legend), `ProjectPage` (per-Scenario Run, "Run all out-of-date" shown when >1 Scenario or any Out of date, status text next to Run, "Running…" state; the model already runs in a worker).
- Cache is stored only in IndexedDB; Results are never put into Automerge docs (integration test checks Project + Baseline docs contain no Indicator data).
- Results store only Indicators (small), not raw outputs. The hash a result carries is computed at Run start, so an Edit landing mid-run correctly leaves it Out of date.

**Decisions / things for a human**
- Test-only hook `window.__lfTest.addEdit(scenarioIndex, key, values)` (installed only when `import.meta.env.DEV`, i.e. the Vite dev server that Playwright uses) writes a whole-series Edit; remove or keep once editors exist (issue 08).
- "Run" button text is unchanged; Playwright locators now use `{ name: 'Run', exact: true }` because "Run all out-of-date" also matches substring.
- Existing tracer-bullet e2e now counts line dots within the incidence chart only (41).
- Added devDependency `fake-indexeddb` for the cache unit test.

**Tests**: domain (hash stable/changes, status), web (cache round trip, five charts, Out of date after Edit + Run clears, reopen from cache without Run, no Results in Automerge docs), Playwright `e2e/results.spec.ts` (Run -> five charts, reload from cache, Edit -> Out of date incl. after reload, Run clears). Full `pnpm test`, `pnpm e2e` (9 passed), `pnpm lint` pass.
