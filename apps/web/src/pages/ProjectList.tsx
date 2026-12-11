import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useRepo, useDocument } from '@automerge/automerge-repo-react-hooks';
import type { AutomergeUrl } from '@automerge/automerge-repo';
import { lastEdit, projectPeople, type ProjectDoc } from '@lf-local/domain';
import { useDisplayName } from '../lib/displayName';
import {
  createProject,
  ImporterUnreachableError,
  importPjnz,
  listProjectUrls,
  UserFacingError,
} from '../lib/projects';
import { importPjnzOffline, OfflineImportUnavailableError } from '../lib/offlineImport';
import { importProjectFile } from '../lib/projectFile';
import { useOnline } from '../lib/useOnline';
import { projectIdOf, projectPath } from '../lib/routes';
import { relativeTime } from '../lib/historyFormat';
import { shareLink } from '../lib/share';
import { AvatarStack } from '../components/ProjectSharing';
import { Badge, Button } from '../components/ui';
import { Check, FolderOpen, Monitor, Upload } from 'lucide-react';

/** Card footer: who the Project is shared with, or "Only you so far" with a quick copy link. */
function SharingState({ doc, url }: { doc: ProjectDoc; url: AutomergeUrl }) {
  const { deviceId, name } = useDisplayName();
  const [copied, setCopied] = useState(false);
  const people = projectPeople(doc, deviceId, name).map((p) => ({ ...p, hereNow: false }));
  const others = people.length - 1;
  if (others > 0) {
    const last = lastEdit(doc);
    return (
      <p
        data-testid="project-sharing"
        className="mt-3 flex items-center gap-2 border-t border-slate-100 pt-3 text-sm text-slate-700"
      >
        <AvatarStack people={people} size="sm" />
        <span>
          Shared with {others} {others === 1 ? 'other' : 'others'}
          {last && ` · ${last.by} edited ${relativeTime(Date.parse(last.at), Date.now())}`}
        </span>
      </p>
    );
  }
  return (
    <p
      data-testid="project-sharing"
      className="mt-3 flex items-center gap-2 border-t border-slate-100 pt-3 text-sm text-slate-600"
    >
      <Monitor size={16} aria-hidden="true" />
      Only you so far ·{/* Above the card's full-size link, so it gets its own clicks. */}
      <button
        type="button"
        className="relative z-10 flex items-center gap-1 font-medium text-blue-700 hover:text-blue-900 focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:outline-none"
        onClick={() => {
          void navigator.clipboard?.writeText(shareLink(projectIdOf(url)));
          setCopied(true);
        }}
      >
        {copied ? (
          <>
            <Check size={14} aria-hidden="true" /> Link copied
          </>
        ) : (
          'Copy share link'
        )}
      </button>
    </p>
  );
}

function ProjectCard({ url }: { url: AutomergeUrl }) {
  const [doc] = useDocument<ProjectDoc>(url);
  if (!doc)
    return (
      <li className="rounded-lg border border-slate-200 bg-white p-4 text-slate-500">
        Loading Project…
      </li>
    );
  const m = doc.baselineMetadata;
  return (
    <li className="relative rounded-lg border border-slate-200 bg-white p-4 shadow-sm transition-shadow focus-within:ring-2 focus-within:ring-blue-600 hover:shadow-md">
      <Link
        className="font-semibold text-slate-900 after:absolute after:inset-0 after:content-[''] focus:outline-none"
        to={projectPath(url)}
      >
        {doc.name}
      </Link>
      <p className="mt-1 text-sm text-slate-600">{m.sourceFilename}</p>
      <div className="mt-3 flex flex-wrap gap-1.5">
        <Badge>
          {m.firstYear}–{m.finalYear}
        </Badge>
        <Badge>Goals base year {m.goalsBaseYear}</Badge>
        <Badge tone="blue">
          {doc.scenarioOrder.length} {doc.scenarioOrder.length === 1 ? 'Scenario' : 'Scenarios'}
        </Badge>
      </div>
      <SharingState doc={doc} url={url} />
    </li>
  );
}

export function ProjectList() {
  const repo = useRepo();
  const { editor } = useDisplayName();
  const navigate = useNavigate();
  const [urls, setUrls] = useState(() => listProjectUrls());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const online = useOnline();
  // Progress of the on-device import, shown while it runs.
  const [progress, setProgress] = useState<string | null>(null);

  /**
   * Imports on this device (Pyodide) by default. Only if the on-device tools cannot be loaded (not
   * downloaded yet, or not deployed here) does it fall back to the import service.
   */
  async function importBaseline(file: File): Promise<Uint8Array> {
    setProgress('Starting');
    try {
      return await importPjnzOffline(file, setProgress);
    } catch (e) {
      if (!(e instanceof OfflineImportUnavailableError) || !online) throw e;
      console.warn('On-device import unavailable, using the import service:', e.message);
      setProgress(null);
      try {
        return await importPjnz(file);
      } catch (serverError) {
        // Neither works: the on-device message explains how to get the tools.
        throw serverError instanceof ImporterUnreachableError ? e : serverError;
      }
    } finally {
      setProgress(null);
    }
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const url = createProject(repo, await importBaseline(file), editor);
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

  const [dragging, setDragging] = useState(false);

  return (
    <section className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-xl font-semibold">Projects</h2>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button variant="primary" disabled={busy} onClick={() => input.current?.click()}>
            <Upload size={16} aria-hidden="true" /> Import PJNZ
          </Button>
          <Button onClick={() => fileInput.current?.click()}>
            <FolderOpen size={16} aria-hidden="true" /> Open Project file
          </Button>
        </div>
        <input
          ref={input}
          type="file"
          accept=".pjnz,.PJNZ,.zip"
          className="sr-only"
          aria-label="New Project from PJNZ"
          tabIndex={-1}
          disabled={busy}
          onChange={(e) => void onFile(e.target.files?.[0])}
        />
        <input
          ref={fileInput}
          type="file"
          accept=".lfproj"
          className="sr-only"
          aria-label="Open Project file"
          tabIndex={-1}
          onChange={(e) => void onProjectFile(e.target.files?.[0])}
        />
      </div>

      <div
        className={`rounded-lg border-2 border-dashed p-4 text-sm text-slate-600 ${
          dragging ? 'border-blue-500 bg-blue-50' : 'border-slate-300'
        }`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void onFile(e.dataTransfer.files[0]);
        }}
      >
        Drop a Spectrum PJNZ file here to create a Project, or use Open Project file for a
        <code className="mx-0.5">.lfproj</code> someone has sent you.
      </div>
      {busy && <p role="status">{progress ? `Importing: ${progress}…` : 'Importing…'}</p>}
      {error && (
        <p role="alert" className="rounded bg-red-50 p-2 text-red-800">
          {error}
        </p>
      )}
      {urls.length === 0 ? (
        <p className="text-slate-600">No Projects on this device yet.</p>
      ) : (
        <ul aria-label="Projects" className="grid gap-3 sm:grid-cols-2">
          {urls.map((u) => (
            <ProjectCard key={u} url={u} />
          ))}
        </ul>
      )}
    </section>
  );
}
