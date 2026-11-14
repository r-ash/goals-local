# 10 — ART coverage editor

Status: done
Blocked by: 08

## What to build

- Catalogue entry: one Input series per sex for adult (15+) ART coverage, backed by `art15plus_num` + `art15plus_isperc` (PRD table). Baseline years with `isperc == 0` displayed as numbers (read-only); editable years after the Goals base year as % coverage. Applying an Edit writes fractions into `art15plus_num` and sets `art15plus_isperc = 1` for edited years.
- If the Baseline's `art_entry_option != 0`, show the editor as unavailable with an explanation (don't silently do nothing).
- Same editor shell, helper ("reach X% by year Y") and Revert as issue 08.

## Acceptance criteria

- [ ] Unit tests: extraction, application (incl. isperc flip), validation, unavailable case.
- [ ] Playwright on the demo fixture: lower female ART coverage to 60% by 2030 in a Scenario → Run → Number on ART lower and AIDS deaths higher than the first Scenario after the base year.

## Comments

### Agent notes (issue 10)

**Built**
- `packages/domain/src/edits.ts`: `art_cov|male` / `art_cov|female` now supported. `readSeries` reads raw `art15plus_num` (numbers where the Baseline `isperc == 0`); `applyEdits` writes the Edit's fractions into `art15plus_num` and forces `art15plus_isperc = 1` for every year after the Goals base year (history untouched, dtype of isperc preserved, Baseline never mutated); `validateEdit` (length, 0-1 after the base year, history must equal Baseline - history may be numbers > 1); `artCoverageAvailable` / `ART_UNAVAILABLE_REASON` (when `art_entry_option != 0` validation fails and `applyEdits` does not apply ART Edits, as the model ignores them); `artBaselineIsPerc`, `artEditableBaseline`, `reachArtTarget`.
- Web: `components/ArtCoverageEditor.tsx` (same shell as the PrEP coverage editor: series per sex, year table with history read-only, numbers shown as "N on ART", "Reach X% by year Y", Revert to Baseline). Shows an explanatory "unavailable" notice when `art_entry_option != 0`. Wired into the Scenario inputs panel in `ProjectPage`.
- `IndicatorChart` now renders a visually-hidden data table (`<testid>-data`, one row per year, one column per Scenario) - useful for screen readers and lets e2e tests assert on Indicator values.

**Decisions a human should know**
- An ART Edit sets coverage for ALL years after the base year. Where the Baseline holds a *number* on ART in future years (isperc 0), the editor starts from the last prior coverage (0% if none) because a number cannot be converted to a coverage without population data; if the base year itself is a number the "reach" ramp starts from 0%. (SouthAfrica.PJNZ is coverage from the base year, so this edge is only unit-tested.)
- A malformed (wrong-length) Edit now throws in `applyEdits` for `art_cov` keys, like the PrEP keys; the issue 06 e2e used a 1-value junk `art_cov|male` Edit via the test hook, so it now passes a full-length series.

**Tests**: domain `edits.test.ts` (extraction, application incl. isperc flip, helper, validation, unavailable case); web `ArtCoverageEditor.test.tsx`; Playwright `e2e/art-editor.spec.ts` (SouthAfrica: duplicate, female ART to 60% by 2030, Run all -> 2030 Number on ART lower, AIDS deaths higher, Impact deaths averted negative). `pnpm test`, `pnpm e2e` (13 passed) and `pnpm lint` pass.
