# 12 — Conflicts: detect, show, adopt the other version

Status: ready-for-agent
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
