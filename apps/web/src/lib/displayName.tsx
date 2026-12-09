import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { generateName } from '@lf-local/domain';
import { Button } from '../components/ui';

const KEY = 'lf-local:displayName';
const DEVICE_KEY = 'lf-local:deviceId';

/** A random id for this device (browser profile), stored once. Not secret, not an account. */
export function loadOrCreateDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_KEY);
    if (existing) return existing;
    const id = crypto.randomUUID();
    localStorage.setItem(DEVICE_KEY, id);
    return id;
  } catch {
    return crypto.randomUUID(); // storage unavailable: a new id each session
  }
}

export function loadDisplayName(): string | null {
  try {
    return localStorage.getItem(KEY)?.trim() || null;
  } catch {
    return null;
  }
}

function saveDisplayName(name: string): void {
  try {
    localStorage.setItem(KEY, name);
  } catch {
    /* kept in memory for this session only */
  }
}

/** The stored name, or a freshly generated one (stored) when this device has none yet. */
export function loadOrCreateDisplayName(random?: () => number): string {
  const existing = loadDisplayName();
  if (existing) return existing;
  const name = generateName(random);
  saveDisplayName(name);
  return name;
}

interface DisplayNameValue {
  /** This device's display name. Also what is recorded as `editedBy` and on every change. */
  name: string;
  /** Same as `name`; kept for call sites that record an author. */
  editor: string;
  /** This device's id: how it is listed among a Project's Collaborators and in presence. */
  deviceId: string;
  setName(name: string): void;
}

const Ctx = createContext<DisplayNameValue>({
  name: 'unknown',
  editor: 'unknown',
  deviceId: 'unknown',
  setName: () => {},
});

export function DisplayNameProvider({ children }: { children: ReactNode }) {
  const [name, setNameState] = useState<string>(() => loadOrCreateDisplayName());
  const [deviceId] = useState(loadOrCreateDeviceId);
  const setName = useCallback((n: string) => {
    const trimmed = n.trim();
    if (!trimmed) return;
    saveDisplayName(trimmed);
    setNameState(trimmed);
  }, []);
  const value = useMemo(
    () => ({ name, editor: name, deviceId, setName }),
    [name, deviceId, setName],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useDisplayName(): DisplayNameValue {
  return useContext(Ctx);
}

/** Up to two initials: "wandering_wombat" -> "WW", "Thandi" -> "T". */
export function initials(name: string): string {
  const parts = name.split(/[\s_-]+/).filter(Boolean);
  return parts
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');
}

/** Header control: shows the display name and lets the user change it. */
export function DisplayNameControl() {
  const { name, setName } = useDisplayName();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  if (!editing) {
    return (
      <button
        type="button"
        className="flex items-center gap-2 rounded-md px-2 py-1 text-sm hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:outline-none"
        aria-label={`Display name: ${name}. Change`}
        title="Change your display name"
        onClick={() => {
          setDraft(name);
          setEditing(true);
        }}
      >
        <span
          aria-hidden="true"
          className="flex h-7 w-7 items-center justify-center rounded-full bg-blue-100 text-xs font-semibold text-blue-800"
        >
          {initials(name)}
        </span>
        <strong className="font-medium" data-testid="display-name">
          {name}
        </strong>
      </button>
    );
  }
  return (
    <form
      role="group"
      aria-label="Display name"
      className="flex flex-wrap items-center gap-2 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        if (!draft.trim()) return;
        setName(draft);
        setEditing(false);
      }}
    >
      <label htmlFor="display-name-input">Name</label>
      <input
        id="display-name-input"
        className="rounded border border-slate-300 px-2 py-1"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
      />
      <Button type="submit" variant="primary" size="sm">
        Save display name
      </Button>
      <Button size="sm" onClick={() => setEditing(false)}>
        Cancel
      </Button>
    </form>
  );
}
