# 02 — Generated display names + author on every change

Status: ready-for-agent
Blocked by: 01

## What to build

See PRD section B.

- **Name generator:** a pure `adjective_animal` generator in domain with about 60 × 60 words (preferably African animals). The display name provider generates and stores a name on first load when none is stored. It never overwrites an existing name. Remove the `Anonymous` placeholder.
- **One change helper:** all Project doc writes go through it. It attaches `{ message: JSON.stringify({ v: 1, by, action? }) }`. This covers:
  - Scenario add, rename, duplicate, delete and Reference change.
  - Edits: set, revert and resolve conflict.
  - Project creation. If `repo.create` can't carry a message, create the doc and then make an initial stamped change.
  - Test hooks.
- A small parser for the message, which tolerates a missing or invalid message.

## Acceptance criteria

- [ ] Unit tests: the generator gives the `^[a-z]+_[a-z]+$` format, is deterministic given an injected random source, and the word lists have no duplicates.
- [ ] Unit test: with a fresh localStorage the provider stores a generated name; an existing name is kept.
- [ ] Unit or integration test using a real Automerge Repo: each kind of Project change (add, rename, duplicate, delete Scenario; set Reference; set, revert and resolve an Edit; create Project) produces a change whose decoded message has the current display name.
- [ ] A grep check (in a test, or documented in Comments) shows no remaining direct calls to `change(` or `handle.change(` on Project docs outside the helper, apart from the helper's own implementation and test setup.
- [ ] Full `pnpm test`, `pnpm lint` and `pnpm e2e` pass.

## Comments
