import { useState } from 'react';
import { Pencil } from 'lucide-react';
import { Button, IconButton } from './ui';

/** The Project's name as the page heading, with a pencil button to rename it in place. */
export function ProjectTitle({
  name,
  onRename,
}: {
  name: string;
  onRename: (name: string) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  if (draft !== null)
    return (
      <form
        className="flex items-center gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          if (!draft.trim()) return;
          if (draft.trim() !== name) onRename(draft);
          setDraft(null);
        }}
      >
        <input
          aria-label="Project name"
          className="w-72 max-w-full rounded border border-slate-300 px-2 py-1 text-lg font-semibold"
          value={draft}
          autoFocus
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && setDraft(null)}
        />
        <Button type="submit" size="sm" variant="primary" disabled={!draft.trim()}>
          Save name
        </Button>
        <Button type="button" size="sm" onClick={() => setDraft(null)}>
          Cancel
        </Button>
      </form>
    );
  return (
    <div className="flex min-w-0 items-center gap-1">
      <h2 className="truncate text-xl font-semibold" title={name}>
        {name}
      </h2>
      <IconButton
        label="Rename Project"
        icon={<Pencil size={15} />}
        onClick={() => setDraft(name)}
      />
    </div>
  );
}
