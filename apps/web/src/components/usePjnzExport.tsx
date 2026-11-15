import { useId, useRef, useState, type ReactNode } from 'react';
import type { Scenario } from '@lf-local/domain';
import { exportScenarioPjnz } from '../lib/exportPjnz';
import { downloadBytes } from '../lib/projectFile';
import { useOnline } from '../lib/useOnline';

export const PJNZ_OFFLINE_REASON =
  'Exporting a PJNZ is done by the server, so it needs an internet connection.';

export interface PjnzExport {
  online: boolean;
  busy: boolean;
  /** Why the action is unavailable, or undefined when it can be used. */
  reason: string | undefined;
  /** Id of the element that carries the offline explanation (for `aria-describedby`). */
  noteId: string;
  /** Open the file picker for the original PJNZ. */
  openPicker: () => void;
  /** The hidden file input. Render it somewhere that stays mounted while a menu closes. */
  fileInput: ReactNode;
  /** The result message (success, skipped series or error), if any. */
  feedback: ReactNode;
}

/**
 * "Download as PJNZ" for one Scenario. Server-side (needs a connection) and needs the original
 * PJNZ, which the Project does not store: the user picks it again. The action itself is rendered
 * by the caller (a menu item); this hook owns the file input and the outcome message.
 */
export function usePjnzExport(
  scenario: Pick<Scenario, 'name' | 'edits'>,
  exporter: typeof exportScenarioPjnz = exportScenarioPjnz,
): PjnzExport {
  const online = useOnline();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'error' | 'info'; text: string } | null>(null);
  const noteId = useId();

  async function onFile(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setMessage(null);
    try {
      const out = await exporter(file, scenario);
      downloadBytes(out.bytes, out.filename);
      setMessage({
        kind: 'info',
        text: out.skipped.length
          ? `Downloaded. Not representable in a PJNZ and left unchanged: ${out.skipped.join(', ')}.`
          : 'Downloaded.',
      });
    } catch (e) {
      setMessage({ kind: 'error', text: e instanceof Error ? e.message : 'Export failed.' });
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  }

  return {
    online,
    busy,
    reason: online ? undefined : PJNZ_OFFLINE_REASON,
    noteId,
    openPicker: () => input.current?.click(),
    fileInput: (
      <input
        ref={input}
        type="file"
        accept=".pjnz,.PJNZ,.zip"
        className="sr-only"
        aria-label={`Original PJNZ for ${scenario.name}`}
        tabIndex={-1}
        onChange={(e) => void onFile(e.target.files?.[0])}
      />
    ),
    feedback: message && (
      <span
        role={message.kind === 'error' ? 'alert' : 'status'}
        className={message.kind === 'error' ? 'text-xs text-red-800' : 'text-xs text-slate-600'}
      >
        {message.text}
      </span>
    ),
  };
}
