# 09 — PrEP product mix editor

Status: done
Blocked by: 08

## What to build

- Catalogue entry: one Input series per sex × Risk group covering **all Products × years** (CONTEXT.md "Input series"). Products in verified index order with readable labels (oral daily, oral monthly, oral + condom, injectable 1-month, injectable 2-month (CAB-LA), injectable 6-month (lenacapavir), ring, bNAbs, implant, PEP).
- Editor: for a selected sex × Risk group, a products × years table (or a per-year stacked view) for years after the Goals base year; shares shown as %; each year must sum to 100% when PrEP coverage > 0 (show running sum; block save or offer "normalise"). Helper: "From year Y, set mix to …" applying a mix to all later years, optionally linearly transitioning from the current mix between base year and Y.
- Hidden/disabled for female MSM groups.
- Edit semantics as in issue 08 (whole series atomic).

## Acceptance criteria

- [x] Unit tests: mix series extraction/application into `prep_method_mix` (column-major indexing!), sum validation, transition helper.
- [x] Playwright on the demo fixture: in a Scenario with a PrEP coverage scale-up, switch the mix from 100% oral daily to 50% oral daily / 50% injectable 6-month from 2027 → Run → new infections differ from the oral-only Scenario (direction consistent with higher effectiveness/adherence of the injectable in `prep_effectiveness`).

## Comments

### Agent notes (issue 09)

**Built**
- `packages/domain/src/edits.ts`: `prep_mix|sex|riskGroup` is now a supported Input series (all 10 Risk groups for male, 5 for female; female MSM groups hidden). Series layout is **product-major**: `values[product * nYears + yearIndex]` (length 10 x nYears); `readSeries`/`applyEdits` map it to/from column-major `prep_method_mix` via `prepMixOffset`. `validateEdit` for mix: length, each share 0-1, history (<= base year) equals Baseline, and every year after the base year sums to 100% (+/-1e-6) or is entirely zero (allowed, since coverage may be 0 there; the existing no-mix warning covers coverage > 0 with a zero mix). New helpers `mixAt`, `mixSum`, `normaliseMix`, `setMixFrom` (from year Y set mix; optional linear transition from the base-year mix; a zero base-year mix jumps straight to target; target normalised; from-year <= base year treated as base year + 1), `N_PRODUCTS`.
- Web `components/PrepMixEditor.tsx`, rendered under the coverage editor in the Scenario inputs panel: series grid (shows the 2030 top Product), years x Products table of % shares after the base year with running Sum column (red when not 100%), a draft model: edits and the helper change a draft; "Save mix" (disabled until valid) writes one whole-series Edit; "Normalise to 100%", "Discard changes", "Revert mix to Baseline". Same no-mix warning.

**Tests**: domain `edits.test.ts` (mix extraction/application with column-major indexing, no mutation, validation, normalise, transition, set-from, scenario application); web `PrepMixEditor.test.tsx`; Playwright `e2e/prep-mix-editor.spec.ts` on SouthAfrica.PJNZ. `pnpm test`, `pnpm lint`, `pnpm e2e` (12 passed) green. The older `e2e/prep-editor.spec.ts` selectors were scoped to the coverage editor (series names are now duplicated across the two editors).

**Measurement** (SouthAfrica.PJNZ, female medium-risk heterosexual PrEP coverage to 60% by 2030): cumulative infections averted vs the Reference Scenario = 74,041 with the Baseline mix, 114,450 when the mix is switched from 2027 to 50% oral daily / 50% injectable 6-month (lenacapavir). Direction as expected (higher effectiveness/adherence of the injectable).

**For a human**: the e2e Scenario B is a duplicate of A (the duplicate copies Edits), so only the mix differs. Saving a mix does not change coverage; where the mix is all zero and coverage > 0 the warning shows.
