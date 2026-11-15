# 08 — Visual polish pass + docs

Status: ready-for-agent
Blocked by: none (runs last; works with whatever earlier issues delivered)

## What to build

- **Polish pass.** Run the whole app on the Ethiopia fixture (`pnpm dev`) with two Scenarios, Edits on PrEP coverage, product mix and ART, Results run, and History with entries.
  - Take fresh screenshots of every main screen and state at 1440×900 and 1024×768: Project list, Inputs tabs, drag chart with all three point states, Results, History blade, a Scenario `⋯` menu open, and a Conflict if feasible.
  - Review them critically: consistency of spacing, typography, colour, icon sizes, empty states, alignment, truncation, focus rings.
  - Fix what you find, keeping changes small and safe.
  - Save the final set as `.scratch/history-ui-chart-editor/screenshots/final-*.png`.
- **Docs.** Update `docs/architecture.md` (UI kit and layout, History derivation and the author stamp, the drag chart and personal locks, where locks are stored) and `README.md` where commands or behaviour changed.
- **Domain terms.** Make sure every new domain term used in the UI is in `CONTEXT.md`.

## Acceptance criteria

- [ ] Final screenshots committed. Comments list each problem found and fixed, or deliberately left with the reason.
- [ ] `docs/architecture.md` and the README are updated.
- [ ] Full `pnpm test`, `pnpm lint` and `pnpm e2e` pass.

## Comments
