# 04 — History blade UI

Status: ready-for-agent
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
