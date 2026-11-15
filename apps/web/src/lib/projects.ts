import type { AutomergeUrl, Repo } from '@automerge/automerge-repo';
import { createProjectDoc } from './projectChange';
import {
  decodeBaseline,
  defaultProjectName,
  newProjectDoc,
  type Baseline,
  type BaselineDoc,
} from '@lf-local/domain';

export const IMPORTER_URL: string =
  (import.meta.env.VITE_IMPORTER_URL as string | undefined) ?? 'http://localhost:8000';

const REGISTRY_KEY = 'lf-local:projects';

/** Error whose message is safe to show to the user. */
export class UserFacingError extends Error {}

/** The importer service could not be reached (offline, server down). Offline import may help. */
export class ImporterUnreachableError extends UserFacingError {}

/** Local registry of Project URLs on this device (the Project documents live in the Repo). */
export function listProjectUrls(): AutomergeUrl[] {
  try {
    const raw = localStorage.getItem(REGISTRY_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? (parsed.filter((u) => typeof u === 'string') as AutomergeUrl[])
      : [];
  } catch {
    return [];
  }
}

export function registerProject(url: AutomergeUrl): void {
  const urls = listProjectUrls();
  if (urls.includes(url)) return;
  try {
    localStorage.setItem(REGISTRY_KEY, JSON.stringify([...urls, url]));
  } catch {
    /* storage unavailable: Project is still reachable by its link */
  }
}

/** Uploads a PJNZ to the importer and returns the gzipped Baseline bytes. */
export async function importPjnz(file: File, importerUrl = IMPORTER_URL): Promise<Uint8Array> {
  const form = new FormData();
  form.append('file', file, file.name);
  let res: Response;
  try {
    res = await fetch(`${importerUrl}/import`, { method: 'POST', body: form });
  } catch {
    throw new ImporterUnreachableError(
      'Could not reach the importer service: importing on the server needs an internet connection.',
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
        ? `This file could not be imported: ${detail}`
        : `The importer rejected this file (HTTP ${res.status}).`,
    );
  }
  return new Uint8Array(await res.arrayBuffer());
}

/** Creates the Baseline doc and Project doc in the Repo and registers the Project locally. */
export function createProject(repo: Repo, baselineBytes: Uint8Array, by: string): AutomergeUrl {
  const baseline = decodeBaseline(baselineBytes);
  const baselineHandle = repo.create<BaselineDoc>({ schemaVersion: 1, bytes: baselineBytes });
  const projectHandle = createProjectDoc(
    repo,
    by,
    newProjectDoc({
      name: defaultProjectName(baseline.metadata),
      baselineDocUrl: baselineHandle.url,
      baselineMetadata: baseline.metadata,
    }),
  );
  registerProject(projectHandle.url);
  return projectHandle.url;
}

export async function createProjectFromPjnz(
  repo: Repo,
  file: File,
  by: string,
  importerUrl?: string,
): Promise<AutomergeUrl> {
  return createProject(repo, await importPjnz(file, importerUrl), by);
}

export function decodeBaselineDoc(doc: BaselineDoc): Baseline {
  return decodeBaseline(doc.bytes);
}
