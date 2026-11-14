import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useRepo, useDocument } from '@automerge/automerge-repo-react-hooks';
import type { AutomergeUrl } from '@automerge/automerge-repo';
import type { ProjectDoc } from '@lf-local/domain';
import { createProjectFromPjnz, listProjectUrls, UserFacingError } from '../lib/projects';
import { importProjectFile } from '../lib/projectFile';
import { projectPath } from '../lib/routes';

function ProjectRow({ url }: { url: AutomergeUrl }) {
  const [doc] = useDocument<ProjectDoc>(url);
  if (!doc) return <li className="py-2 text-gray-500">Loading Project…</li>;
  const m = doc.baselineMetadata;
  return (
    <li className="py-2">
      <Link className="font-medium text-blue-700 underline" to={projectPath(url)}>
        {doc.name}
      </Link>
      <span className="ml-2 text-sm text-gray-600">
        {m.sourceFilename} · {m.firstYear}–{m.finalYear} · Goals base year {m.goalsBaseYear}
      </span>
    </li>
  );
}

export function ProjectList() {
  const repo = useRepo();
  const navigate = useNavigate();
  const [urls, setUrls] = useState(() => listProjectUrls());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const url = await createProjectFromPjnz(repo, file);
      setUrls(listProjectUrls());
      navigate(projectPath(url));
    } catch (e) {
      setError(
        e instanceof UserFacingError
          ? e.message
          : 'Something went wrong while creating the Project from this file.',
      );
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  }

  async function onProjectFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    try {
      const url = await importProjectFile(repo, new Uint8Array(await file.arrayBuffer()));
      setUrls(listProjectUrls());
      navigate(projectPath(url));
    } catch (e) {
      setError(
        e instanceof UserFacingError ? e.message : 'Something went wrong while opening this file.',
      );
    } finally {
      if (fileInput.current) fileInput.current.value = '';
    }
  }

  return (
    <section>
      <h2 className="text-xl font-semibold">Projects</h2>
      <div className="mt-4">
        <label className="block text-sm font-medium" htmlFor="pjnz-upload">
          New Project from PJNZ
        </label>
        <input
          id="pjnz-upload"
          ref={input}
          type="file"
          accept=".pjnz,.PJNZ,.zip"
          disabled={busy}
          onChange={(e) => void onFile(e.target.files?.[0])}
        />
        {busy && <p role="status">Importing…</p>}
        {error && (
          <p role="alert" className="mt-2 rounded bg-red-50 p-2 text-red-800">
            {error}
          </p>
        )}
      </div>
      <div className="mt-4">
        <label className="block text-sm font-medium" htmlFor="lfproj-open">
          Open Project file
        </label>
        <input
          id="lfproj-open"
          ref={fileInput}
          type="file"
          accept=".lfproj"
          onChange={(e) => void onProjectFile(e.target.files?.[0])}
        />
        <p className="text-sm text-gray-600">
          Works offline. If this Project is already on this device, the file&apos;s changes are
          merged into it.
        </p>
      </div>
      {urls.length === 0 ? (
        <p className="mt-6 text-gray-600">No Projects on this device yet.</p>
      ) : (
        <ul aria-label="Projects" className="mt-6 divide-y">
          {urls.map((u) => (
            <ProjectRow key={u} url={u} />
          ))}
        </ul>
      )}
    </section>
  );
}
