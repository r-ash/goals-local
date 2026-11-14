import { useId, useRef, useState } from 'react';
import type { Scenario } from '@lf-local/domain';
import { exportScenarioPjnz } from '../lib/exportPjnz';
import { downloadBytes } from '../lib/projectFile';
import { useOnline } from '../lib/useOnline';

/**
 * "Download as PJNZ" for one Scenario. Server-side (needs a connection) and needs the original
 * PJNZ, which the Project does not store: the user picks it again.
 */
export function ExportPjnzButton({
  scenario,
  sourceFilename,
  exporter = exportScenarioPjnz,
}: {
  scenario: Pick<Scenario, 'name' | 'edits'>;
  sourceFilename: string;
  exporter?: typeof exportScenarioPjnz;
}) {
  const online = useOnline();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'error' | 'info'; text: string } | null>(null);
  const noteId = useId();
  const reason = 'Exporting a PJNZ is done by the server, so it needs an internet connection.';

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

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        className="rounded border px-2 py-1 text-sm disabled:opacity-50"
        aria-label={`Download ${scenario.name} as PJNZ`}
        aria-describedby={online ? undefined : noteId}
        disabled={!online || busy}
        title={
          online ? `Choose the original ${sourceFilename} to write this Scenario into` : reason
        }
        onClick={() => input.current?.click()}
      >
        {busy ? 'Exporting…' : 'Download as PJNZ'}
      </button>
      <input
        ref={input}
        type="file"
        accept=".pjnz,.PJNZ,.zip"
        className="sr-only"
        aria-label={`Original PJNZ for ${scenario.name}`}
        tabIndex={-1}
        onChange={(e) => void onFile(e.target.files?.[0])}
      />
      {!online && (
        <span id={noteId} className="text-xs text-gray-600">
          {reason}
        </span>
      )}
      {message && (
        <span
          role={message.kind === 'error' ? 'alert' : 'status'}
          className={message.kind === 'error' ? 'text-xs text-red-800' : 'text-xs text-gray-600'}
        >
          {message.text}
        </span>
      )}
    </span>
  );
}
