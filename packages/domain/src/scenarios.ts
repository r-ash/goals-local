import type { Edit, ProjectDoc, Scenario } from './project';
import type { Indicators } from './indicators';

/**
 * Scenario management as pure functions that mutate an Automerge change draft (or any plain
 * ProjectDoc). Edits are copied as fresh objects so whole-series Edit semantics are preserved.
 */

const cloneEdit = (e: Edit): Edit => ({
  values: [...e.values],
  editedBy: e.editedBy,
  editedAt: e.editedAt,
});

/** Add a Scenario with no Edits; returns its id. */
export function addScenario(
  doc: ProjectDoc,
  name: string,
  now: Date = new Date(),
  newId: () => string = () => crypto.randomUUID(),
): string {
  const id = newId();
  doc.scenarios[id] = { name, createdAt: now.toISOString(), edits: {} };
  doc.scenarioOrder.push(id);
  return id;
}

/** Copy a Scenario (with its Edits), placed directly after the original; returns the new id. */
export function duplicateScenario(
  doc: ProjectDoc,
  sourceId: string,
  now: Date = new Date(),
  newId: () => string = () => crypto.randomUUID(),
): string {
  const src = doc.scenarios[sourceId];
  if (!src) throw new Error('No such Scenario');
  const id = newId();
  const edits: Record<string, Edit> = {};
  for (const [k, e] of Object.entries(src.edits)) edits[k] = cloneEdit(e);
  doc.scenarios[id] = { name: `${src.name} (copy)`, createdAt: now.toISOString(), edits };
  doc.scenarioOrder.splice(doc.scenarioOrder.indexOf(sourceId) + 1, 0, id);
  return id;
}

export function renameScenario(doc: ProjectDoc, id: string, name: string): void {
  const sc: Scenario | undefined = doc.scenarios[id];
  if (!sc) throw new Error('No such Scenario');
  const trimmed = name.trim();
  if (!trimmed) throw new Error('A Scenario needs a name');
  sc.name = trimmed;
}

/**
 * Delete a Scenario. The last Scenario cannot be deleted. Deleting the Reference Scenario
 * reassigns the reference to the first remaining Scenario.
 */
export function deleteScenario(doc: ProjectDoc, id: string): void {
  if (!doc.scenarios[id]) throw new Error('No such Scenario');
  if (doc.scenarioOrder.length <= 1) throw new Error('The last Scenario cannot be deleted');
  delete doc.scenarios[id];
  const i = doc.scenarioOrder.indexOf(id);
  if (i >= 0) doc.scenarioOrder.splice(i, 1);
  const first = doc.scenarioOrder[0];
  if (doc.referenceScenarioId === id || !doc.scenarios[doc.referenceScenarioId]) {
    doc.referenceScenarioId = first!;
  }
}

export function setReferenceScenario(doc: ProjectDoc, id: string): void {
  if (!doc.scenarios[id]) throw new Error('No such Scenario');
  doc.referenceScenarioId = id;
}

/**
 * The effective Reference Scenario id: the stored one if it still exists, else the first
 * Scenario (a Collaborator's concurrent delete can leave a dangling reference after a merge).
 */
export function effectiveReferenceId(
  doc: Pick<ProjectDoc, 'scenarios' | 'scenarioOrder' | 'referenceScenarioId'>,
): string {
  return doc.scenarios[doc.referenceScenarioId]
    ? doc.referenceScenarioId
    : (doc.scenarioOrder.find((id) => doc.scenarios[id]) ?? doc.referenceScenarioId);
}

export interface ImpactPeriod {
  from: number;
  /** Requested last year; clipped to the Project's final year. */
  to: number;
}

export interface Impact {
  infectionsAverted: number;
  deathsAverted: number;
}

/** Default Impact periods: 2026–2030 and 2026–final year. */
export function defaultImpactPeriods(finalYear: number): ImpactPeriod[] {
  const out: ImpactPeriod[] = [{ from: 2026, to: Math.min(2030, finalYear) }];
  if (finalYear > 2030) out.push({ from: 2026, to: finalYear });
  return out;
}

function sumOver(
  values: (number | null)[],
  firstYear: number,
  a: number,
  b: number,
): number | null {
  let total = 0;
  for (let y = a; y <= b; y++) {
    const v = values[y - firstYear];
    if (v === undefined || v === null || Number.isNaN(v)) return null;
    total += v;
  }
  return total;
}

/**
 * Impact of Scenario S vs Reference R over [from, to]: Σ(R − S) of new infections and AIDS
 * deaths. Positive = averted; negative = S is worse. Clips `to` to the final year; returns null
 * when the period is empty or a needed year is missing.
 */
export function computeImpact(
  reference: Indicators,
  scenario: Indicators,
  period: ImpactPeriod,
  firstYear: number,
  finalYear: number,
): Impact | null {
  const a = Math.max(period.from, firstYear);
  const b = Math.min(period.to, finalYear);
  if (b < a) return null;
  const diff = (r: (number | null)[], s: (number | null)[]) => {
    const rs = sumOver(r, firstYear, a, b);
    const ss = sumOver(s, firstYear, a, b);
    return rs === null || ss === null ? null : rs - ss;
  };
  const infectionsAverted = diff(reference.newInfections, scenario.newInfections);
  const deathsAverted = diff(reference.aidsDeaths, scenario.aidsDeaths);
  if (infectionsAverted === null || deathsAverted === null) return null;
  return { infectionsAverted, deathsAverted };
}
