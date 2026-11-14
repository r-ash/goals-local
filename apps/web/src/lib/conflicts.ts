import { getConflicts } from '@automerge/automerge';
import type { Edit, ProjectDoc } from '@lf-local/domain';

/**
 * A Conflict (CONTEXT.md): two Collaborators made different Edits to the same Input series of the
 * same Scenario without seeing each other's change. Automerge keeps one value (`kept`, the
 * deterministic winner, which is what `edits[key]` reads); the others stay in the document's
 * history and are returned here so the user can adopt one.
 */
export interface EditConflict {
  scenarioId: string;
  seriesKey: string;
  kept: Edit;
  /** Concurrent Edits that differ from `kept`, oldest first. */
  others: Edit[];
}

const sameEdit = (a: Edit, b: Edit): boolean =>
  a.values.length === b.values.length && a.values.every((v, i) => v === b.values[i]);

const plain = (e: Edit): Edit => ({
  values: [...e.values],
  editedBy: e.editedBy,
  editedAt: e.editedAt,
});

/** Conflicts on one Scenario's Edits. Concurrent identical values are not a Conflict. */
export function scenarioConflicts(doc: ProjectDoc, scenarioId: string): EditConflict[] {
  const sc = doc.scenarios[scenarioId];
  if (!sc) return [];
  const out: EditConflict[] = [];
  for (const key of Object.keys(sc.edits)) {
    const kept = sc.edits[key];
    if (!kept) continue;
    const all = getConflicts(sc.edits, key) as Record<string, Edit> | undefined;
    if (!all) continue;
    const others = Object.values(all)
      .filter((e) => e && Array.isArray(e.values) && !sameEdit(e, kept))
      .map(plain)
      .sort((a, b) => a.editedAt.localeCompare(b.editedAt));
    // De-duplicate alternatives that carry the same values.
    const unique = others.filter((e, i) => others.findIndex((o) => sameEdit(o, e)) === i);
    if (unique.length) out.push({ scenarioId, seriesKey: key, kept: plain(kept), others: unique });
  }
  return out;
}

/** Every Conflict in a Project, in Scenario order. */
export function projectConflicts(doc: ProjectDoc): EditConflict[] {
  const ids = [
    ...doc.scenarioOrder,
    ...Object.keys(doc.scenarios).filter((s) => !doc.scenarioOrder.includes(s)),
  ];
  return ids.flatMap((sid) => scenarioConflicts(doc, sid));
}

/**
 * Resolve a Conflict by writing the chosen Edit again as a fresh whole-series Edit. Writing a new
 * value to the key supersedes every concurrent value, so Automerge reports no Conflict afterwards.
 * Used for both "Use this version" (an `other`) and "Keep current" (the `kept`). The original
 * author and time are preserved so attribution stays truthful.
 */
export function resolveConflict(
  scenario: { edits: Record<string, Edit> },
  seriesKey: string,
  chosen: Edit,
): void {
  scenario.edits[seriesKey] = {
    values: [...chosen.values],
    editedBy: chosen.editedBy,
    editedAt: chosen.editedAt,
  };
}
