# 12 — Conflicts: detect, show, adopt the other version

Status: done
Blocked by: 11, 08

## What to build

- Detect Conflicts on `scenarios[id].edits[seriesKey]` using Automerge's conflict API (`getConflicts` / equivalent in the current automerge-repo version). A Conflict is two concurrent different Edits to the same Input series in the same Scenario (CONTEXT.md).
- UI: conflicted series flagged in the series grid and in a Project-level "Conflicts (n)" badge; the series view shows "Kept: <name>'s version (edited <time>)" vs "Also edited by <name>" with a chart/table diff and **Use this version**. Adopting writes the chosen value as a new Edit (which resolves the Automerge conflict). "Keep current" also resolves by re-writing the kept value.
- Concurrent Edits to **different** series must merge silently (no Conflict).
- Concurrent "Revert to Baseline" vs Edit on the same series: define and document behaviour (Automerge delete vs set) and handle it sensibly in the UI.

## Acceptance criteria

- [ ] Unit tests with two Automerge docs forked and merged: same series → conflict detected with both values; different series → no conflict; adopt resolves.
- [ ] Playwright, contexts A and B both offline, edit the same PrEP coverage series differently, both reconnect → both see the Conflict, the same kept version, and the other version; A adopts the other → Conflict cleared on both.
- [ ] Playwright: A and B edit different series offline → both Edits present after reconnect, no Conflict.

## Comments

### Agent notes (issue 12)

**Built**
- `apps/web/src/lib/conflicts.ts`: `projectConflicts` / `scenarioConflicts` use Automerge `getConflicts(scenario.edits, key)`; a Conflict = concurrent Edits whose `values` differ (concurrent identical values are not a Conflict). Returns the kept Edit (Automerge's deterministic winner = what `edits[key]` reads) plus the other versions. `resolveConflict` re-writes the chosen Edit as a fresh whole-series Edit (original author/time preserved); that supersedes all concurrent values so the Conflict clears and syncs. Used for both "Use this version" and "Keep current".
- UI: `ConflictPanel` (Kept: <name>'s version (edited <time>); Also edited by <name>; differing-values table kept vs other, product-aware for the mix; Use this version / Keep current), `conflict` badge on the series button in all three editors, Project-level "Conflicts (n)" badge with a list that opens the Scenario's editors.
- Domain package stays Automerge-free; detection lives in the web app.

**Revert vs Edit (documented decision)**: Automerge resolves a concurrent delete and set on one key in favour of the set, so a concurrent "Revert to Baseline" and Edit leaves the Edit in place with no Conflict (the revert is effectively lost). Covered by a unit test. Acceptable for the PoC: the user sees the Edit still there and can revert again.

**Tests**: 5 unit tests (two forked+merged docs: same series conflict with both values and same kept on both replicas; different series silent; identical values not a Conflict; adopt/keep resolve and survive a merge; revert-vs-edit). Playwright `conflicts.spec.ts`: both contexts offline edit same PrEP series differently -> both see Conflicts (1), same kept version, the other version; the non-kept user adopts -> cleared on both; different series -> both Edits present, no Conflict. Full `pnpm test`, `pnpm lint`, `pnpm e2e` (18) pass.

**For a human**: "A adopts the other" is implemented as whichever Collaborator's version was not kept adopting the other (kept winner is decided by Automerge, not predictable in advance).
