# 08 — PrEP coverage editor (and the shared Edit machinery)

Status: done
Blocked by: 07

## What to build

- `packages/domain`: Input series catalogue entry for PrEP coverage (keys, labels, sex × Risk group, female MSM groups excluded), read series from Baseline, apply Edit into params, validate (0–1, history years equal Baseline).
- Shared Edit operations: set Edit (always assigns a whole new value — ADR-0002), revert to Baseline (delete key), list edited series. Store `editedBy` (display name; use a placeholder until issue 11 adds names) and `editedAt`.
- Editor UI in the Scenario view: choose Intervention (PrEP coverage) → grid of series (sex × Risk group) showing current 2030 value and an "edited" marker → selected series year table (years ≤ Goals base year read-only/greyed, after it editable, shown as %) + "Reach X% by year Y" helper (linear from base-year value, hold after Y) + Revert.
- Warning on series where coverage > 0 but the PrEP product mix for that sex × Risk group is all zero (PrEP has no effect).
- Editing makes that Scenario's Results Out of date.

## Acceptance criteria

- [ ] Unit tests: series extraction, Edit application into `prep_cov`, helper interpolation, validation.
- [ ] Unit test: setting an Edit replaces the whole series object (no per-year mutation in Automerge).
- [ ] Playwright on the demo fixture: duplicate first Scenario → set a PrEP scale-up via the helper → Run both → new infections lower in the edited Scenario after the base year; Impact shows infections averted > 0.
- [ ] Playwright: reload → Edit persisted; Revert → series back to Baseline.

## Comments

### Agent notes (issue 08)

**Built**
- `packages/domain/src/edits.ts`: shared Edit machinery. `readSeries` (Baseline series for a key), `validateEdit` (length, 0-1, history years <= Goals base year must equal Baseline), `applyEdits` (writes each Edit into a copy of `prep_cov`; Baseline never mutated; Edits to series not yet supported, e.g. `art_cov|*`, are ignored rather than throwing so documents from later/other clients cannot crash a run), `reachTarget` (history from Baseline, linear from base-year value, held after target year; target year <= base year is treated as base year + 1), `setEdit` (always assigns a fresh Edit object + fresh array, ADR-0002), `revertEdit`, `listEditedSeries`, `prepCoverageWithoutMix` (years after the base year with coverage > 0 but all-zero mix, read from the effective params so it will also see mix Edits from issue 09). `applyScenario` now calls `applyEdits`.
- Web: `components/PrepCoverageEditor.tsx` (series grid sex x Risk group with the 2030 value and an "edited" marker, year table with history greyed/read-only and editable years after the base year as %, committed on blur/Enter as a whole-series Edit, "Reach X% by year Y" helper, Revert to Baseline, no-mix warning). `ProjectPage`: per-Scenario "Edit inputs" button opens the editor panel for that Scenario; edits go through `setEdit`/`revertEdit` inside Automerge `change`. Results become Out of date through the existing input hash.
- `editedBy` uses the placeholder "Anonymous" (`PLACEHOLDER_EDITOR`) until issue 11.

**Tests**: domain `edits.test.ts` (extraction, application into `prep_cov`, helper interpolation, validation, set/revert/list, warning); web `PrepCoverageEditor.test.tsx` (grid, history read-only, helper, typed cell validation, revert, warning) plus an Automerge test that re-setting an Edit emits no per-year in-place puts (whole-series replacement); Playwright `e2e/prep-editor.spec.ts` on SouthAfrica.PJNZ (duplicate -> Edit inputs -> female medium-risk heterosexual scale to 60% by 2030 via helper -> Run all -> Impact infections averted > 0; further Edit -> Out of date; reload persists; Revert restores Baseline). `pnpm test`, `pnpm e2e` (11 passed), `pnpm lint` pass.

**For a human**: the e2e uses female medium-risk heterosexual, not female high-risk heterosexual, because the latter has an all-zero product mix in SouthAfrica.PJNZ (the known quirk), so scaling it would have no effect - the editor shows the warning there. The test-only `window.__lfTest.addEdit` hook is kept (still used by issue 06 e2e tests). Series buttons show the value in 2030 (or the final year if earlier). Per PRD, MSM-LR/MR/HR PrEP coverage inputs are shown but the model currently ignores them (noted in `inputSeries.ts`).
