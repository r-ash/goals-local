# 09 — PrEP product mix editor

Status: ready-for-agent
Blocked by: 08

## What to build

- Catalogue entry: one Input series per sex × Risk group covering **all Products × years** (CONTEXT.md "Input series"). Products in verified index order with readable labels (oral daily, oral monthly, oral + condom, injectable 1-month, injectable 2-month (CAB-LA), injectable 6-month (lenacapavir), ring, bNAbs, implant, PEP).
- Editor: for a selected sex × Risk group, a products × years table (or a per-year stacked view) for years after the Goals base year; shares shown as %; each year must sum to 100% when PrEP coverage > 0 (show running sum; block save or offer "normalise"). Helper: "From year Y, set mix to …" applying a mix to all later years, optionally linearly transitioning from the current mix between base year and Y.
- Hidden/disabled for female MSM groups.
- Edit semantics as in issue 08 (whole series atomic).

## Acceptance criteria

- [ ] Unit tests: mix series extraction/application into `prep_method_mix` (column-major indexing!), sum validation, transition helper.
- [ ] Playwright on the demo fixture: in a Scenario with a PrEP coverage scale-up, switch the mix from 100% oral daily to 50% oral daily / 50% injectable 6-month from 2027 → Run → new infections differ from the oral-only Scenario (direction consistent with higher effectiveness/adherence of the injectable in `prep_effectiveness`).

## Comments
