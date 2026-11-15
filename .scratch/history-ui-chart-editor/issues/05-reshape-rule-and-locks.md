# 05 — Reshape rule + personal locks (pure + storage)

Status: ready-for-agent
Blocked by: 01

## What to build

See PRD section D, "Reshape rule" and "Locks are personal".

- `packages/domain`: `reshapeSeries({ values, firstYear, goalsBaseYear, lockedYears, year, value, leftAnchorAtBase? })`. It returns new values per the rule:
  - Interpolate from the nearest locked year on the left.
  - Interpolate to the next manually locked year on the right if there is one; otherwise hold the new value to the end.
  - Clamp to 0–1 and round to 0.001.
  - Throw (or return unchanged) when the target year is locked.
  - `leftAnchorAtBase` overrides the base-year value used for interpolation; ART needs this.
- `isHistoryYear` helper.
- **Locks store** in `apps/web/src/lib/locks.ts`: localStorage, keyed by Project id, Scenario id and series key, holding calendar years. Functions `get`, `toggle` and `clear`, plus a React hook. History years are always reported as locked and cannot be toggled. The store tolerates storage being unavailable.
- **Revert hook-up:** reverting a series clears this device's locks for it, in the existing revert path.

## Acceptance criteria

- [ ] Unit tests for the three worked examples in the PRD, exactly as written. Also cover: dragging the first free year after the base year; dragging the final year; R immediately next to Y; clamping above 100% and below 0%; rounding; a locked target year; `leftAnchorAtBase`.
- [ ] Unit tests for the locks store: toggle, persist across instances, history years not toggleable, clear on revert, keys isolated per Project, Scenario and series, storage throwing.
- [ ] Full `pnpm test` and `pnpm lint` pass.

## Comments
