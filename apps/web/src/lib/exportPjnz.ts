import type { Scenario } from '@lf-local/domain';
import { IMPORTER_URL, ImporterUnreachableError, UserFacingError } from './projects';

export interface PjnzExport {
  bytes: Uint8Array;
  filename: string;
  /** Input series the PJNZ format cannot represent (not written). */
  skipped: string[];
}

/** The Scenario's Edits as plain `{ inputSeriesKey: number[] }` for the importer's /export. */
export function editsPayload(scenario: Pick<Scenario, 'edits'>): Record<string, number[]> {
  return Object.fromEntries(
    Object.entries(scenario.edits).map(([key, edit]) => [key, Array.from(edit.values)]),
  );
}

/**
 * Asks the importer service to write the Scenario's Edits into the original PJNZ. Needs a
 * connection; the original PJNZ is supplied by the user because the Project does not store it.
 */
export async function exportScenarioPjnz(
  original: File,
  scenario: Pick<Scenario, 'edits'>,
  importerUrl = IMPORTER_URL,
): Promise<PjnzExport> {
  const form = new FormData();
  form.append('file', original, original.name);
  form.append('edits', JSON.stringify(editsPayload(scenario)));
  let res: Response;
  try {
    res = await fetch(`${importerUrl}/export`, { method: 'POST', body: form });
  } catch {
    throw new ImporterUnreachableError(
      'Could not reach the importer service: exporting a PJNZ needs an internet connection.',
    );
  }
  if (!res.ok) {
    let detail = '';
    try {
      const body = (await res.json()) as { detail?: unknown };
      if (typeof body.detail === 'string') detail = body.detail;
    } catch {
      /* not JSON */
    }
    throw new UserFacingError(
      detail
        ? `The PJNZ could not be exported: ${detail}`
        : `The importer rejected the export (HTTP ${res.status}).`,
    );
  }
  let skipped: string[] = [];
  try {
    skipped = JSON.parse(res.headers.get('X-Export-Skipped') ?? '[]') as string[];
  } catch {
    /* header missing */
  }
  const stem = original.name.replace(/\.[^.]+$/, '');
  return {
    bytes: new Uint8Array(await res.arrayBuffer()),
    filename: `${stem}-scenario.PJNZ`,
    skipped,
  };
}
