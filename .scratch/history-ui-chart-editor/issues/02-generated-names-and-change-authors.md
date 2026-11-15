# 02 — Generated display names + author on every change

Status: done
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

### Agent notes (issue 02)

- Domain: `names.ts` (`generateName(random)`, 64 adjectives x 61 African animals, no duplicates) and `changeMessage.ts` (`encodeChangeMessage` / `parseChangeMessage`, tolerant of missing or invalid messages). `PLACEHOLDER_EDITOR` ("Anonymous") is removed; `setEdit`'s `editedBy` is now required.
- Web: `lib/projectChange.ts` holds the single write path. `changeProject(handleOrChangeFn, by, fn, action?)` stamps `{v:1,by,action?}`; `createProjectDoc` creates a Project doc. `ProjectPage` wraps `useDocument`'s change function with it; `testHook` uses it with the stored display name.
- Decision: `repo.create()` cannot carry a message and adds an unstamped, empty initial change. So `createProjectDoc` builds the doc with `A.change(A.init(), {message}, ...)` and `repo.import(A.save(doc))`. The Project doc's only change is the stamped `create-project`. `createProject` / `createProjectFromPjnz` now take `by`.
- `DisplayNameProvider` generates and stores a name on first load (`loadOrCreateDisplayName`), never overwriting. The first-run "Choose a display name" prompt is gone; the header control only shows/edits the name (Cancel always available). e2e `sync-share` updated: A renames via the control, B asserts a generated name of the right format.
- Action hints used: create-project, duplicate-scenario, rename-scenario, set-reference, delete-scenario, resolve-conflict, revert-edit. Add and set-edit carry no hint (a diff distinguishes them).
- Tests: names/changeMessage unit tests (domain); `projectChange.test.ts` (real Repo: every change kind is stamped; createProject stamped; grep test that no `.change(` / `A.change(` remains in non-test web source outside `projectChange.ts`); App.test drives New/Duplicate/Rename/Set reference/Delete through the UI and decodes the change messages; sync.test covers generate / keep existing / deterministic.
- Grep check (documented too): the grep test scans `apps/web/src` non-test files; test setup files still call `handle.change` directly (allowed).
- `pnpm test`, `pnpm lint`, `pnpm e2e` (24) all pass. No UI layout changed, so no new screenshots (header avatar now shows generated name initials, e.g. "WW").
- Note: "Baseline lacks prep_cov" stderr noise in web unit tests is pre-existing (small test baseline).
