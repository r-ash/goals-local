/**
 * The author stamp on every Project doc change. It is stored as JSON in the Automerge change
 * message, e.g. `{"v":1,"by":"wandering_wombat","action":"resolve-conflict"}`.
 */
export interface ChangeMessage {
  v: 1;
  /** Display name of the Collaborator who made the change. */
  by: string;
  /** Optional hint for things a diff cannot distinguish. */
  action?: string;
}

export function encodeChangeMessage(by: string, action?: string): string {
  const m: ChangeMessage = action ? { v: 1, by, action } : { v: 1, by };
  return JSON.stringify(m);
}

/** Tolerates a missing or invalid message (changes made before authors were recorded). */
export function parseChangeMessage(message: string | null | undefined): ChangeMessage | null {
  if (!message) return null;
  try {
    const m: unknown = JSON.parse(message);
    if (typeof m !== 'object' || m === null) return null;
    const o = m as Record<string, unknown>;
    if (o.v !== 1 || typeof o.by !== 'string' || !o.by) return null;
    return typeof o.action === 'string' ? { v: 1, by: o.by, action: o.action } : { v: 1, by: o.by };
  } catch {
    return null;
  }
}
