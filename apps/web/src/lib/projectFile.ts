import { parseAutomergeUrl, type AutomergeUrl, type Repo } from '@automerge/automerge-repo';
import type { BaselineDoc, ProjectDoc } from '@lf-local/domain';
import { registerProject, UserFacingError } from './projects';

/**
 * A Project file: one binary file holding the saved Automerge documents of a Project and its
 * Baseline. Layout: magic (8 bytes) | header length (u32 LE) | header (UTF-8 JSON) | project
 * document bytes | Baseline document bytes. Importing merges into any local copy (same URLs).
 */
const MAGIC = new TextEncoder().encode('LFPROJ\u0000\u0001');
export const PROJECT_FILE_VERSION = 1;
export const PROJECT_FILE_EXTENSION = '.lfproj';

interface Header {
  formatVersion: number;
  projectName: string;
  projectUrl: AutomergeUrl;
  baselineUrl: AutomergeUrl;
  projectBytes: number;
  baselineBytes: number;
}

export interface ProjectFileContents {
  header: Header;
  project: Uint8Array;
  baseline: Uint8Array;
}

export function encodeProjectFile(
  info: { projectName: string; projectUrl: AutomergeUrl; baselineUrl: AutomergeUrl },
  project: Uint8Array,
  baseline: Uint8Array,
): Uint8Array {
  const header: Header = {
    formatVersion: PROJECT_FILE_VERSION,
    ...info,
    projectBytes: project.length,
    baselineBytes: baseline.length,
  };
  const h = new TextEncoder().encode(JSON.stringify(header));
  const out = new Uint8Array(MAGIC.length + 4 + h.length + project.length + baseline.length);
  out.set(MAGIC, 0);
  new DataView(out.buffer).setUint32(MAGIC.length, h.length, true);
  let o = MAGIC.length + 4;
  out.set(h, o);
  o += h.length;
  out.set(project, o);
  o += project.length;
  out.set(baseline, o);
  return out;
}

const NOT_A_PROJECT_FILE = 'This is not a Project file (or it is damaged).';

export function decodeProjectFile(bytes: Uint8Array): ProjectFileContents {
  try {
    if (bytes.length < MAGIC.length + 4 || !MAGIC.every((b, i) => bytes[i] === b)) {
      throw new UserFacingError(NOT_A_PROJECT_FILE);
    }
    const hLen = new DataView(bytes.buffer, bytes.byteOffset).getUint32(MAGIC.length, true);
    let o = MAGIC.length + 4;
    const header = JSON.parse(new TextDecoder().decode(bytes.subarray(o, o + hLen))) as Header;
    o += hLen;
    if (header.formatVersion !== PROJECT_FILE_VERSION) {
      throw new UserFacingError(
        `This Project file has format version ${String(header.formatVersion)}, which this app cannot open.`,
      );
    }
    if (o + header.projectBytes + header.baselineBytes !== bytes.length) {
      throw new UserFacingError(NOT_A_PROJECT_FILE);
    }
    parseAutomergeUrl(header.projectUrl);
    parseAutomergeUrl(header.baselineUrl);
    return {
      header,
      project: bytes.slice(o, o + header.projectBytes),
      baseline: bytes.slice(
        o + header.projectBytes,
        o + header.projectBytes + header.baselineBytes,
      ),
    };
  } catch (e) {
    if (e instanceof UserFacingError) throw e;
    throw new UserFacingError(NOT_A_PROJECT_FILE);
  }
}

/** Saves the Project and Baseline docs from this device into Project file bytes. Works offline. */
export async function exportProjectFile(repo: Repo, projectUrl: AutomergeUrl): Promise<Uint8Array> {
  const handle = await repo.find<ProjectDoc>(projectUrl);
  const doc = handle.doc();
  const project = await repo.export(projectUrl);
  const baseline = await repo.export(doc.baselineDocUrl as AutomergeUrl);
  if (!project || !baseline) throw new UserFacingError('This Project is not available to export.');
  return encodeProjectFile(
    { projectName: doc.name, projectUrl, baselineUrl: doc.baselineDocUrl as AutomergeUrl },
    project,
    baseline,
  );
}

export function projectFileName(projectName: string): string {
  const safe = projectName.replace(/[^\w.-]+/g, '_').replace(/^_+|_+$/g, '') || 'project';
  return `${safe}${PROJECT_FILE_EXTENSION}`;
}

/**
 * Adds the file's Project to this Repo, or merges it into the local copy when already present.
 * Returns the Project's URL (registered in the local list).
 */
export async function importProjectFile(repo: Repo, bytes: Uint8Array): Promise<AutomergeUrl> {
  const { header, project, baseline } = decodeProjectFile(bytes);
  const { documentId: projectId } = parseAutomergeUrl(header.projectUrl);
  const { documentId: baselineId } = parseAutomergeUrl(header.baselineUrl);
  // With a document id, Repo.import loads the changes incrementally into that document, i.e. a
  // merge (a plain add when the document is new). The Baseline is immutable so merging is a no-op.
  const baselineHandle = repo.import<BaselineDoc>(baseline, { docId: baselineId });
  const projectHandle = repo.import<ProjectDoc>(project, { docId: projectId });
  await repo.flush([projectId, baselineId]);
  void baselineHandle;
  registerProject(projectHandle.url);
  return projectHandle.url;
}

/** Hands bytes to the browser as a file download (no network involved). */
export function downloadBytes(bytes: Uint8Array, filename: string): void {
  const url = URL.createObjectURL(
    new Blob([bytes as BlobPart], { type: 'application/octet-stream' }),
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Hands CSV text to the browser as a file download (generated locally, works offline). */
export function downloadText(text: string, filename: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
