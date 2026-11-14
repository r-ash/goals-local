import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { PLACEHOLDER_EDITOR } from '@lf-local/domain';

const KEY = 'lf-local:displayName';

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

interface DisplayNameValue {
  /** The chosen name, or null until the user has chosen one. */
  name: string | null;
  /** The name to record as `editedBy`. */
  editor: string;
  setName(name: string): void;
}

const Ctx = createContext<DisplayNameValue>({
  name: null,
  editor: PLACEHOLDER_EDITOR,
  setName: () => {},
});

export function DisplayNameProvider({ children }: { children: ReactNode }) {
  const [name, setNameState] = useState<string | null>(() => loadDisplayName());
  const setName = useCallback((n: string) => {
    const trimmed = n.trim();
    if (!trimmed) return;
    saveDisplayName(trimmed);
    setNameState(trimmed);
  }, []);
  const value = useMemo(
    () => ({ name, editor: name ?? PLACEHOLDER_EDITOR, setName }),
    [name, setName],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useDisplayName(): DisplayNameValue {
  return useContext(Ctx);
}

/** Header control: prompts for a display name until one is chosen, then lets the user change it. */
export function DisplayNameControl() {
  const { name, setName } = useDisplayName();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const prompting = name === null || editing;

  if (!prompting) {
    return (
      <span className="text-sm">
        Display name: <strong data-testid="display-name">{name}</strong>{' '}
        <button
          type="button"
          className="rounded border px-2 py-0.5"
          onClick={() => {
            setDraft(name ?? '');
            setEditing(true);
          }}
        >
          Change
        </button>
      </span>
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
      <label htmlFor="display-name-input">
        {name === null ? 'Choose a display name (shown to Collaborators on your Edits)' : 'Name'}
      </label>
      <input
        id="display-name-input"
        className="rounded border px-2 py-1"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
      />
      <button type="submit" className="rounded bg-blue-700 px-3 py-1 text-white">
        Save display name
      </button>
      {editing && (
        <button
          type="button"
          className="rounded border px-2 py-1"
          onClick={() => setEditing(false)}
        >
          Cancel
        </button>
      )}
    </form>
  );
}
