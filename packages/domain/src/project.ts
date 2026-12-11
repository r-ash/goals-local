import type { Baseline, BaselineMetadata, ParamValue } from './baseline';
import { applyEdits } from './edits';

/** An Edit replaces one whole Input series in a Scenario (ADR-0002). Added by issue 08+. */
export interface Edit {
  /** One value per year, full series. */
  values: number[];
  editedBy: string;
  editedAt: string;
}

export interface Scenario {
  name: string;
  createdAt: string;
  /** At most one Edit per Input series key. */
  edits: Record<string, Edit>;
}

/** Stored (as an Automerge document) in a Project's Baseline doc; never mutated. */
export interface BaselineDoc {
  schemaVersion: 1;
  /** Gzipped Baseline bytes exactly as returned by the importer. */
  bytes: Uint8Array;
}

/** The mergeable Project document (Automerge). */
export interface ProjectDoc {
  schemaVersion: 1;
  name: string;
  /** AutomergeUrl of the BaselineDoc (a plain string here to keep domain free of automerge). */
  baselineDocUrl: string;
  createdAt: string;
  /** Copy of the Baseline metadata so a Project can be listed without decoding the Baseline. */
  baselineMetadata: BaselineMetadata;
  scenarios: Record<string, Scenario>;
  scenarioOrder: string[];
  referenceScenarioId: string;
  /**
   * Every device that has opened this Project, keyed by its device id (see collaborators.ts).
   * Absent in Projects created before it existed; filled in as devices open them.
   */
  collaborators?: Record<string, Collaborator>;
}

/** A device that has opened a Project. */
export interface Collaborator {
  /** The device's display name, kept up to date when it changes. */
  name: string;
  firstOpenedAt: string;
}

export const FIRST_SCENARIO_NAME = 'Baseline scenario';

/** Initial value of a Project document. The first Scenario has no Edits. */
export function newProjectDoc(args: {
  name: string;
  baselineDocUrl: string;
  baselineMetadata: BaselineMetadata;
  now?: Date;
  newId?: () => string;
}): ProjectDoc {
  const now = (args.now ?? new Date()).toISOString();
  const id = (args.newId ?? (() => crypto.randomUUID()))();
  return {
    schemaVersion: 1,
    name: args.name,
    baselineDocUrl: args.baselineDocUrl,
    createdAt: now,
    baselineMetadata: args.baselineMetadata,
    scenarios: { [id]: { name: FIRST_SCENARIO_NAME, createdAt: now, edits: {} } },
    scenarioOrder: [id],
    referenceScenarioId: id,
    // Created empty up front, so two devices adding themselves never race to create the map.
    collaborators: {},
  };
}

/** Default Project name from the Baseline: the projection name, else the country. */
export function defaultProjectName(m: BaselineMetadata): string {
  return m.projectionName.trim() || m.country.trim() || m.sourceFilename;
}

export function renameProject(doc: ProjectDoc, name: string): void {
  const trimmed = name.trim();
  if (!trimmed) throw new Error('A Project needs a name');
  doc.name = trimmed;
}

/**
 * `name`, or `name (2)`, `name (3)`... whichever is not already taken, so importing the same PJNZ
 * twice gives two Projects that can be told apart.
 */
export function uniqueProjectName(name: string, taken: Iterable<string>): string {
  const names = new Set(taken);
  if (!names.has(name)) return name;
  for (let n = 2; ; n++) if (!names.has(`${name} (${n})`)) return `${name} (${n})`;
}

/** Model parameters for a Scenario: the Baseline plus the Scenario's Edits. */
export function applyScenario(
  baseline: Baseline,
  scenario: Pick<Scenario, 'edits'>,
): Record<string, ParamValue> {
  return applyEdits(baseline, scenario.edits);
}
