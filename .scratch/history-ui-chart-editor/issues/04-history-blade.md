# 04 — History blade UI

Status: done
Blocked by: 01, 03

## What to build

See PRD section A.

- Wire the header History icon button to open a right-hand Sheet titled "History".
- **List:** entries from `deriveHistory`, newest first, grouped under day headings. Each row shows:
  - An author avatar (initials) with the author's name.
  - The description in domain language.
  - A relative time, with the exact local time on hover.
- **Expanding:** Edit rows expand to a compact changed-years before → after table.
- **Filter:** "All Scenarios" or one Scenario, including deleted ones marked "(deleted)".
- Footnote: "Times come from each Collaborator's device".
- **Behaviour:** derive lazily when the blade opens and update live on doc changes (local or synced) while it's open. Show an empty state for a new Project.

## Acceptance criteria

- [ ] Component tests: rows render with author, description and time; the filter narrows rows; an Edit row expands to show changed years.
- [ ] Playwright with two Collaborators (separate browser contexts, both online):
  - A renames a Scenario and sets a PrEP coverage Edit.
  - B opens History and sees both entries attributed to A's generated name, within 20 s.
  - B makes an Edit and A's open History updates live.
- [ ] Screenshots of the open blade (1440×900 and 1024×768) are committed and reviewed.
- [ ] Full `pnpm test`, `pnpm lint` and `pnpm e2e` pass.

## Comments

### Agent notes (issue 04)

- Built `components/HistoryBlade.tsx` (Sheet titled "History", opened by the header History icon button, which is now enabled) and `lib/historyFormat.ts` (relative time, exact time, day headings). The list component mounts only while the blade is open, so `deriveHistory` runs lazily; it re-derives on every `project` prop change (local or synced), memoised by heads inside `deriveHistory`. A 30 s tick refreshes relative times.
- Rows: initials avatar, author, description in domain language, summary line (e.g. "2030: 0% → 50%"; the Baseline is supplied through `readSeries` so a first Edit shows its real "before"), relative time with exact local time in the `title`, and an expandable table of only the changed years (before → after, capped at 40 rows; product-mix rows name the Product). Day headings (Today / Yesterday / date), filter select ("All Scenarios" or one; deleted ones read "Name (deleted)", entries with no Scenario only show under All), empty state, footnote "Times come from each Collaborator's device."
- Tests: `HistoryBlade.test.tsx` (6: order/author/description/time, hover time, filter incl. deleted, expand, empty state, live update on doc change); `e2e/history-blade.spec.ts` (two Collaborators in separate contexts: A renames and sets a PrEP Edit, B sees both attributed to A, B renames and A's open blade updates live). Updated the old "History (coming soon) is disabled" assertions in `App.test.tsx` and `e2e/ui-layout.spec.ts` to "History is enabled".
- Screenshots (`screenshots/04-history-blade-1440x900.png`, `-1024x768.png`) on SouthAfrica with an Edit and a rename, reviewed: blade readable, no truncation or overlap, expanded table scrolls inside its own box (max-h) and does not stretch the blade. Noted: times all read "just now" in the fixture, as expected.
- `pnpm test`, `pnpm lint`, `pnpm e2e` (25 tests) all pass. No servers left running.

### Retry 1 notes
- e2e: viewport 1440x900 is now set on the page that takes the screenshot (B); regenerated PNG verified 1440x900 and re-viewed.
- e2e live-update step now has B make a real PrEP coverage Edit (not a rename); asserts A's open blade's top entry is attributed to curious_kudu and says "set PrEP coverage".
- 500-change derivation time (~270 ms) is recorded in issue 03 Comments.
