import * as A from '@automerge/automerge';
import type { DocHandle, Repo } from '@automerge/automerge-repo';
import { encodeChangeMessage, type ProjectDoc } from '@lf-local/domain';

/** Anything with the `change(fn, { message })` shape: a DocHandle or `useDocument`'s change fn. */
export type ProjectChangeFn = (fn: (d: ProjectDoc) => void, options?: { message?: string }) => void;
interface HasChange {
  change: ProjectChangeFn;
}

/**
 * The single place Project doc writes happen. It stamps the Automerge change message with the
 * author (see `ChangeMessage` in domain) so History can say who made each change.
 * Pass a DocHandle or a change function from `useDocument`.
 */
export function changeProject(
  target: HasChange | ProjectChangeFn,
  by: string,
  fn: (d: ProjectDoc) => void,
  action?: string,
): void {
  const message = encodeChangeMessage(by, action);
  if (typeof target === 'function') target(fn, { message });
  else target.change(fn, { message });
}

/**
 * Creates a Project doc in the Repo whose only change is a stamped "create-project" change.
 * (`repo.create` cannot carry a message and would add an unstamped initial change, so the doc is
 * built with Automerge and imported.)
 */
export function createProjectDoc(
  repo: Repo,
  by: string,
  initial: ProjectDoc,
): DocHandle<ProjectDoc> {
  const doc = A.change(
    A.init<ProjectDoc>(),
    { message: encodeChangeMessage(by, 'create-project') },
    (d) => {
      Object.assign(d, initial);
    },
  );
  return repo.import<ProjectDoc>(A.save(doc));
}
