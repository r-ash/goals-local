import type { ProjectDoc } from './project';

/**
 * Who is on a Project. Each device that opens a Project records itself in
 * `ProjectDoc.collaborators` (ADR-0004), so a Project knows it has been shared even if nobody else
 * has edited yet. Who is online *right now* is not stored: it comes from presence messages.
 */

/** True when this device is missing from the Project's Collaborators, or listed under an old name. */
export function needsCollaboratorRecord(
  doc: Pick<ProjectDoc, 'collaborators'>,
  deviceId: string,
  name: string,
): boolean {
  const me = doc.collaborators?.[deviceId];
  return !me || me.name !== name;
}

/** Adds this device to the Project's Collaborators, or updates its name. Call inside a change. */
export function recordCollaborator(
  doc: ProjectDoc,
  deviceId: string,
  name: string,
  now: Date = new Date(),
): void {
  if (!doc.collaborators) doc.collaborators = {};
  const me = doc.collaborators[deviceId];
  if (!me) doc.collaborators[deviceId] = { name, firstOpenedAt: now.toISOString() };
  else if (me.name !== name) me.name = name;
}

/** The most recent Edit in the Project, across all Scenarios. */
export function lastEdit(
  doc: Pick<ProjectDoc, 'scenarios'>,
  by?: string,
): { by: string; at: string } | undefined {
  let best: { by: string; at: string } | undefined;
  for (const sc of Object.values(doc.scenarios ?? {})) {
    for (const e of Object.values(sc.edits ?? {})) {
      if (by !== undefined && e.editedBy !== by) continue;
      if (!best || e.editedAt > best.at) best = { by: e.editedBy, at: e.editedAt };
    }
  }
  return best;
}

export interface ProjectPerson {
  deviceId: string;
  name: string;
  isYou: boolean;
  /** Online on this Project right now (from presence). */
  hereNow: boolean;
  /** When this person's latest Edit was made (by display name), if any. */
  lastEditAt?: string;
  firstOpenedAt?: string;
}

/**
 * Everyone on a Project: the recorded Collaborators plus anyone online who has not synced their
 * record yet. You first, then people here now, then by latest Edit.
 */
export function projectPeople(
  doc: Pick<ProjectDoc, 'collaborators' | 'scenarios'>,
  myDeviceId: string,
  myName: string,
  online: ReadonlyMap<string, string> = new Map(),
): ProjectPerson[] {
  const byId = new Map<string, ProjectPerson>();
  const add = (deviceId: string, name: string, firstOpenedAt?: string) =>
    byId.set(deviceId, {
      deviceId,
      name,
      isYou: deviceId === myDeviceId,
      hereNow: deviceId === myDeviceId || online.has(deviceId),
      lastEditAt: lastEdit(doc, name)?.at,
      firstOpenedAt,
    });
  for (const [id, c] of Object.entries(doc.collaborators ?? {})) add(id, c.name, c.firstOpenedAt);
  for (const [id, name] of online) if (!byId.has(id)) add(id, name);
  add(myDeviceId, myName, doc.collaborators?.[myDeviceId]?.firstOpenedAt);
  const rank = (p: ProjectPerson) => (p.isYou ? 0 : p.hereNow ? 1 : 2);
  return [...byId.values()].sort(
    (a, b) =>
      rank(a) - rank(b) ||
      (b.lastEditAt ?? '').localeCompare(a.lastEditAt ?? '') ||
      a.name.localeCompare(b.name),
  );
}

/** How many other devices have opened the Project (0: only you so far). */
export function otherCollaboratorCount(
  doc: Pick<ProjectDoc, 'collaborators'>,
  myDeviceId: string,
): number {
  return Object.keys(doc.collaborators ?? {}).filter((id) => id !== myDeviceId).length;
}
