# 06 — Results: five Indicators, Run, Out of date, local Results cache

Status: ready-for-agent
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
