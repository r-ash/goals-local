# 07 — ART coverage drag chart + PrEP product mix stacked chart

Status: done
Blocked by: 06

## What to build

See PRD section D, "ART coverage", and the product mix chart.

- **ART coverage editor** uses `SeriesDragChart`:
  - Plot only history years that hold a coverage. Leave a gap and show the note for history years given as numbers.
  - The editable range starts from `artEditableBaseline`.
  - `leftAnchorAtBase` follows the `reachArtTarget` rule.
  - When `artCoverageAvailable` is false, keep the existing explanation and show no chart.
- **PrEP product mix editor:** add a read-only stacked-area chart of Product shares by year for the selected series. Use Recharts AreaChart with stackOffset `expand` (or equivalent), years from 2010 to final, and a legend with Product names. Editing stays in the table and helpers.

## Acceptance criteria

- [ ] Component tests: the ART chart omits number-valued history years and shows the note; dragging ART saves a valid coverage Edit using the base-year anchor rule; the unavailable case shows the explanation and no chart.
- [ ] Component test: the mix chart renders one area per Product with non-zero share and updates when the mix Edit changes.
- [ ] Playwright: drag ART 2030 up on the demo fixture; the Values table shows the ramp, and Run changes number on ART.
- [ ] Screenshots committed and reviewed.
- [ ] Full `pnpm test`, `pnpm lint` and `pnpm e2e` pass.

## Comments

- Built: ART coverage editor now uses the drag chart (via a new small wrapper `LockedDragChart.tsx` that wires `SeriesDragChart` to this device's `useLocks`; the PrEP coverage editor was refactored to use it too, replacing its private `PrepDragChart`). `SeriesDragChart` gained a `gapYears` prop: no point for those years and the Baseline and Scenario lines break there; their values are also ignored for the auto-zoom (they are people counts, not coverage). ART passes the history years where `artBaselineIsPerc` is false as gaps and shows "History before YYYY is given as numbers on ART, not coverage." (YYYY = first year holding a coverage). The chart's editable values and Baseline line use `artEditableBaseline`; `leftAnchorAtBase` = base-year coverage, or 0 when the base year holds a number (same rule as `reachArtTarget`). Unavailable ART still shows the existing explanation and no chart. The ART editor layout matches PrEP coverage (series buttons above, full-width editor), the year table sits in a closed-by-default "Values" `<details>`, and the helper hint says it ignores locks.
- PrEP product mix: read-only `PrepMixChart` (Recharts `AreaChart`, `stackOffset="expand"`, 2010 to final year, one `Area` per Product with any non-zero share, legend of Product names). It shows the saved Edit, not the unsaved draft. Tests need a fake `ResizeObserver` in jsdom because `ResponsiveContainer` measures 0.
- Tests: 4 new `ArtCoverageEditor` tests (gap + note, drag saves a ramp from the base-year coverage, 0% anchor when the base year is a number, unavailable shows no chart); 1 new `PrepMixEditor` test (one area per non-zero Product, updates after saving a mix Edit). New e2e `e2e/art-drag-chart.spec.ts` (SouthAfrica: drag ART 2030 up, Values table shows the ramp and held tail, Run changes people on ART in 2030, mix chart visible). `art-editor.spec.ts` now opens Values before reading the table (UI moved, assertions unchanged).
- Visual self-check: `screenshots/07-art-chart-*.png` and `07-mix-chart-*.png` at 1440x900 and 1024x768 (SouthAfrica, two Scenarios, edits on ART and mix). Checked: History band and grey dots, hollow free points, dashed Baseline, legend, note, Values collapsed; no overlap or horizontal page scroll. The mix chart shows two stacked Products with the transition ramp and a legend. Known: the ART note mentions "before 2000" although the chart starts at 2010 (it describes the Baseline, which is correct); at 1024 px axis text is small (as in 06). A first mix screenshot used a one-Product series (flat green), so the screenshot now edits a mix to show two.
- Flaky, unrelated: in one full e2e run the sync-server process crashed with an unhandled automerge-repo `withTimeout` (60 s) error part-way, failing `smoke` sync-server health and the two `sync-share` tests; see the final e2e result below.
- Final: `pnpm lint`, `pnpm test` and `pnpm e2e` (27 tests) all pass on the re-run.
