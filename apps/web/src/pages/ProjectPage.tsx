import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useDocument, useRepo } from '@automerge/automerge-repo-react-hooks';
import {
  addScenario,
  applyScenario,
  computeIndicators,
  csvFileName,
  defaultImpactPeriods,
  impactToCsv,
  resultsToCsv,
  deleteScenario,
  duplicateScenario,
  effectiveReferenceId,
  renameScenario,
  revertEdit,
  setEdit,
  setReferenceScenario,
  inputHash,
  resultsStatus,
  type BaselineDoc,
  type Indicators,
  type ProjectDoc,
  type ResultsStatus,
} from '@lf-local/domain';
import type { AutomergeUrl } from '@automerge/automerge-repo';
import { projectUrlFromParam } from '../lib/routes';
import { decodeBaselineDoc, registerProject } from '../lib/projects';
import { useDisplayName } from '../lib/displayName';
import { shareLink } from '../lib/share';
import {
  downloadBytes,
  downloadText,
  exportProjectFile,
  projectFileName,
} from '../lib/projectFile';
import { useRunner } from '../lib/runner';
import { useResultsCache } from '../lib/resultsCache';
import { INDICATOR_DEFS } from '../lib/indicatorDefs';
import { IndicatorChart, SCENARIO_COLOURS, type ChartScenario } from '../components/IndicatorChart';
import { PrepCoverageEditor } from '../components/PrepCoverageEditor';
import { ArtCoverageEditor } from '../components/ArtCoverageEditor';
import { PrepMixEditor } from '../components/PrepMixEditor';
import { projectConflicts, resolveConflict, scenarioConflicts } from '../lib/conflicts';
import { ImpactTable } from '../components/ImpactTable';
import { ExportPjnzButton } from '../components/ExportPjnzButton';

export function ProjectPage() {
  const { id = '' } = useParams();
  const url = projectUrlFromParam(id);
  const [project, changeProject] = useDocument<ProjectDoc>(url);
  // Opening a shared link adds the Project to this device's list.
  useEffect(() => {
    if (project) registerProject(url);
  }, [project, url]);
  if (!project) {
    return (
      <p role="status" className="text-gray-600">
        Loading Project… (a Project shared with you needs a connection the first time it is opened)
      </p>
    );
  }
  return <LoadedProject project={project} projectId={id} change={changeProject} />;
}

interface ScenarioResults {
  inputHash: string;
  indicators: Indicators;
}

const STATUS_LABEL: Record<ResultsStatus, string> = {
  none: 'No Results yet',
  current: 'Results up to date',
  'out-of-date': 'Results out of date',
};

function LoadedProject({
  project,
  projectId,
  change,
}: {
  project: ProjectDoc;
  projectId: string;
  change: (fn: (d: ProjectDoc) => void) => void;
}) {
  const [hidden, setHidden] = useState<string[]>([]);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const repo = useRepo();
  const [fileError, setFileError] = useState<string | null>(null);
  async function onDownloadFile() {
    setFileError(null);
    try {
      downloadBytes(
        await exportProjectFile(repo, projectUrlFromParam(projectId)),
        projectFileName(project.name),
      );
    } catch {
      setFileError('Could not create the Project file.');
    }
  }
  const { editor } = useDisplayName();
  const referenceId = effectiveReferenceId(project);
  const [baselineDoc] = useDocument<BaselineDoc>(project.baselineDocUrl as AutomergeUrl);
  const runner = useRunner();
  const cache = useResultsCache();
  const baseline = useMemo(
    () => (baselineDoc ? decodeBaselineDoc(baselineDoc) : undefined),
    [baselineDoc],
  );
  const [results, setResults] = useState<Record<string, ScenarioResults>>({});
  const [running, setRunning] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const m = project.baselineMetadata;
  const conflicts = useMemo(() => projectConflicts(project), [project]);
  const [showConflicts, setShowConflicts] = useState(false);

  // Show the last Results immediately from the local cache (Out of date if inputs changed).
  const loadedFor = useRef<string | null>(null);
  useEffect(() => {
    if (loadedFor.current === projectId) return;
    loadedFor.current = projectId;
    let cancelled = false;
    void Promise.all(
      project.scenarioOrder.map(async (sid) => [sid, await cache.get(projectId, sid)] as const),
    ).then((entries) => {
      if (cancelled) return;
      setResults((prev) => {
        const next = { ...prev };
        for (const [sid, c] of entries)
          if (c && !next[sid]) next[sid] = { inputHash: c.inputHash, indicators: c.indicators };
        return next;
      });
    });
    return () => {
      cancelled = true;
      loadedFor.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, cache]);

  const hashes = useMemo(
    () =>
      Object.fromEntries(
        project.scenarioOrder.flatMap((sid) => {
          const sc = project.scenarios[sid];
          return sc ? [[sid, inputHash(project.baselineDocUrl, sc)] as const] : [];
        }),
      ),
    [project],
  );
  const statusOf = (sid: string): ResultsStatus =>
    resultsStatus(hashes[sid] ?? '', results[sid]?.inputHash);

  const run = useCallback(
    async (scenarioId: string) => {
      const scenario = project.scenarios[scenarioId];
      if (!baseline || !scenario) return;
      const hash = inputHash(project.baselineDocUrl, scenario);
      setRunning((r) => [...r, scenarioId]);
      setError(null);
      try {
        const params = applyScenario(baseline, scenario);
        const raw = await runner.run(params, { firstYear: m.firstYear, finalYear: m.finalYear });
        const indicators = computeIndicators(raw);
        setResults((r) => ({ ...r, [scenarioId]: { inputHash: hash, indicators } }));
        await cache.put(projectId, scenarioId, {
          inputHash: hash,
          indicators,
          computedAt: new Date().toISOString(),
        });
      } catch (e) {
        setError(`The model run failed: ${(e as Error).message}`);
      } finally {
        setRunning((r) => r.filter((x) => x !== scenarioId));
      }
    },
    [baseline, cache, m.finalYear, m.firstYear, project, projectId, runner],
  );

  async function runAllOutOfDate() {
    for (const sid of project.scenarioOrder) {
      if (statusOf(sid) !== 'current') await run(sid);
    }
  }

  const hasAnyResults = project.scenarioOrder.some((sid) => results[sid]);
  function onDownloadCsv() {
    const date = new Date().toISOString().slice(0, 10);
    const scs = project.scenarioOrder.flatMap((sid) => {
      const sc = project.scenarios[sid];
      return sc
        ? [{ id: sid, name: sc.name, status: statusOf(sid), indicators: results[sid]?.indicators }]
        : [];
    });
    const opts = {
      projectName: project.name,
      exportDate: date,
      firstYear: m.firstYear,
      finalYear: m.finalYear,
    };
    downloadText(resultsToCsv(scs, opts), csvFileName(project.name, 'results', date));
    if (scs.length > 1) {
      downloadText(
        impactToCsv(scs, referenceId, defaultImpactPeriods(m.finalYear), opts),
        csvFileName(project.name, 'impact', date),
      );
    }
  }
  const busy = running.length > 0;
  const anyOutOfDate = project.scenarioOrder.some((sid) => statusOf(sid) === 'out-of-date');
  const chartScenarios: ChartScenario[] = project.scenarioOrder.flatMap((sid, i) => {
    const sc = project.scenarios[sid];
    const r = results[sid];
    return sc && r && !hidden.includes(sid)
      ? [
          {
            id: sid,
            name: sc.name,
            colourIndex: i,
            status: statusOf(sid),
            indicators: r.indicators,
          },
        ]
      : [];
  });

  return (
    <section>
      <p>
        <Link className="text-blue-700 underline" to="/">
          ← Projects
        </Link>
      </p>
      <h2 className="mt-2 text-xl font-semibold">{project.name}</h2>
      <p className="mt-1">
        <button
          type="button"
          className="rounded border px-3 py-1 text-sm"
          aria-expanded={sharing}
          onClick={() => setSharing(!sharing)}
        >
          Share
        </button>
        <button
          type="button"
          className="ml-2 rounded border px-3 py-1 text-sm"
          onClick={() => void onDownloadFile()}
        >
          Download Project file
        </button>
        {fileError && (
          <span role="alert" className="ml-2 text-red-800">
            {fileError}
          </span>
        )}
      </p>
      {sharing && (
        <div className="mt-2 rounded border p-3 text-sm" aria-label="Share this Project">
          <label htmlFor="share-link">Anyone with this link can view and edit this Project.</label>
          <div className="mt-1 flex gap-2">
            <input
              id="share-link"
              readOnly
              className="w-full rounded border px-2 py-1"
              value={shareLink(projectId)}
              onFocus={(e) => e.currentTarget.select()}
            />
            <button
              type="button"
              className="rounded border px-3 py-1"
              onClick={() => void navigator.clipboard?.writeText(shareLink(projectId))}
            >
              Copy
            </button>
          </div>
          <p className="mt-1 text-gray-600">
            Changes sync through the server whenever you are online. The link needs the Project to
            have synced at least once.
          </p>
        </div>
      )}
      <p className="text-sm text-gray-600">
        Years {m.firstYear}–{m.finalYear} · Goals base year {m.goalsBaseYear}
      </p>

      {conflicts.length > 0 && (
        <div className="mt-2">
          <button
            type="button"
            data-testid="conflicts-badge"
            className="rounded bg-red-100 px-3 py-1 text-sm font-medium text-red-900"
            aria-expanded={showConflicts}
            onClick={() => setShowConflicts(!showConflicts)}
          >
            Conflicts ({conflicts.length})
          </button>
          {showConflicts && (
            <ul aria-label="Conflicts" className="mt-2 space-y-1 text-sm">
              {conflicts.map((c) => (
                <li key={`${c.scenarioId}/${c.seriesKey}`}>
                  <button
                    type="button"
                    className="text-blue-700 underline"
                    onClick={() => setEditingId(c.scenarioId)}
                  >
                    {project.scenarios[c.scenarioId]?.name ?? c.scenarioId} — {c.seriesKey}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <ul aria-label="Scenarios" className="mt-4 space-y-2">
        {project.scenarioOrder.map((sid, i) => {
          const sc = project.scenarios[sid];
          if (!sc) return null;
          const status = statusOf(sid);
          const colour = SCENARIO_COLOURS[i % SCENARIO_COLOURS.length];
          const isOnly = project.scenarioOrder.length <= 1;
          return (
            <li
              key={sid}
              data-testid={`scenario-${sid}`}
              className="flex flex-wrap items-center gap-3"
            >
              <span
                aria-hidden="true"
                className="inline-block h-3 w-3 rounded-full"
                style={{ background: colour }}
              />
              {renaming === sid ? (
                <form
                  className="flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!draftName.trim()) return;
                    change((d) => renameScenario(d, sid, draftName));
                    setRenaming(null);
                  }}
                >
                  <input
                    aria-label="Scenario name"
                    className="rounded border px-2 py-1"
                    value={draftName}
                    autoFocus
                    onChange={(e) => setDraftName(e.target.value)}
                  />
                  <button type="submit" className="rounded border px-2 py-1">
                    Save name
                  </button>
                  <button
                    type="button"
                    className="rounded border px-2 py-1"
                    onClick={() => setRenaming(null)}
                  >
                    Cancel
                  </button>
                </form>
              ) : (
                <span className="font-medium">{sc.name}</span>
              )}
              {sid === referenceId && (
                <span className="rounded bg-gray-200 px-2 text-xs">Reference Scenario</span>
              )}
              <button
                type="button"
                className="rounded bg-blue-700 px-3 py-1 text-white disabled:opacity-50"
                disabled={!baseline || busy}
                onClick={() => void run(sid)}
              >
                Run
              </button>
              {running.includes(sid) ? (
                <span role="status">Running…</span>
              ) : (
                <span
                  data-testid={`results-status-${sid}`}
                  data-status={status}
                  className={
                    status === 'out-of-date'
                      ? 'rounded bg-amber-100 px-2 text-amber-900'
                      : status === 'current'
                        ? 'text-green-700'
                        : 'text-gray-600'
                  }
                >
                  {STATUS_LABEL[status]}
                </span>
              )}
              <label className="flex items-center gap-1 text-sm">
                <input
                  type="checkbox"
                  checked={!hidden.includes(sid)}
                  onChange={(e) =>
                    setHidden((h) => (e.target.checked ? h.filter((x) => x !== sid) : [...h, sid]))
                  }
                />
                Show <span className="sr-only">{sc.name}</span> in charts
              </label>
              <button
                type="button"
                className="rounded border px-2 py-1 text-sm"
                aria-label={`Edit inputs of ${sc.name}`}
                aria-expanded={editingId === sid}
                onClick={() => setEditingId(editingId === sid ? null : sid)}
              >
                Edit inputs
              </button>
              {Object.keys(sc.edits).length > 0 && (
                <span className="text-xs text-gray-600">
                  {Object.keys(sc.edits).length} edited series
                </span>
              )}
              <ExportPjnzButton scenario={sc} sourceFilename={m.sourceFilename} />
              <button
                type="button"
                className="rounded border px-2 py-1 text-sm"
                aria-label={`Rename ${sc.name}`}
                onClick={() => {
                  setRenaming(sid);
                  setDraftName(sc.name);
                }}
              >
                Rename
              </button>
              <button
                type="button"
                className="rounded border px-2 py-1 text-sm"
                aria-label={`Duplicate ${sc.name}`}
                onClick={() => change((d) => void duplicateScenario(d, sid))}
              >
                Duplicate
              </button>
              {confirmDelete === sid ? (
                <span role="alertdialog" aria-label={`Confirm delete ${sc.name}`}>
                  Delete “{sc.name}”?{' '}
                  <button
                    type="button"
                    className="rounded bg-red-700 px-2 py-1 text-sm text-white"
                    onClick={() => {
                      change((d) => deleteScenario(d, sid));
                      setConfirmDelete(null);
                    }}
                  >
                    Confirm delete
                  </button>{' '}
                  <button
                    type="button"
                    className="rounded border px-2 py-1 text-sm"
                    onClick={() => setConfirmDelete(null)}
                  >
                    Keep
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  className="rounded border px-2 py-1 text-sm disabled:opacity-50"
                  aria-label={`Delete ${sc.name}`}
                  disabled={isOnly}
                  title={isOnly ? 'The last Scenario cannot be deleted' : undefined}
                  onClick={() => setConfirmDelete(sid)}
                >
                  Delete
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="rounded border px-3 py-1"
          onClick={() =>
            change((d) => void addScenario(d, `Scenario ${d.scenarioOrder.length + 1}`))
          }
        >
          New Scenario
        </button>
        {project.scenarioOrder.length > 1 && (
          <label className="flex items-center gap-2 text-sm">
            Reference Scenario
            <select
              className="rounded border px-2 py-1"
              value={referenceId}
              onChange={(e) => change((d) => setReferenceScenario(d, e.target.value))}
            >
              {project.scenarioOrder.map((sid) => (
                <option key={sid} value={sid}>
                  {project.scenarios[sid]?.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {(project.scenarioOrder.length > 1 || anyOutOfDate) && (
        <button
          type="button"
          className="mt-3 rounded border border-blue-700 px-3 py-1 text-blue-700 disabled:opacity-50"
          disabled={!baseline || busy}
          onClick={() => void runAllOutOfDate()}
        >
          Run all out-of-date
        </button>
      )}
      {editingId && project.scenarios[editingId] && (
        <section aria-label="Scenario inputs" className="mt-4 rounded border p-3">
          <h3 className="text-lg font-semibold">Edit inputs</h3>
          <p className="text-sm text-gray-600">
            Editing Scenario “{project.scenarios[editingId].name}”. Edits make its Results out of
            date until you run it again.
          </p>
          {baseline ? (
            <>
              <PrepCoverageEditor
                baseline={baseline}
                scenario={project.scenarios[editingId]}
                conflicts={scenarioConflicts(project, editingId)}
                onResolveConflict={(key, edit) =>
                  change((d) => {
                    const sc = d.scenarios[editingId];
                    if (sc) resolveConflict(sc, key, edit);
                  })
                }
                onSetEdit={(key, values) =>
                  change((d) => {
                    const sc = d.scenarios[editingId];
                    if (sc) setEdit(sc, key, values, editor);
                  })
                }
                onRevert={(key) =>
                  change((d) => {
                    const sc = d.scenarios[editingId];
                    if (sc) revertEdit(sc, key);
                  })
                }
              />
              <PrepMixEditor
                baseline={baseline}
                scenario={project.scenarios[editingId]}
                conflicts={scenarioConflicts(project, editingId)}
                onResolveConflict={(key, edit) =>
                  change((d) => {
                    const sc = d.scenarios[editingId];
                    if (sc) resolveConflict(sc, key, edit);
                  })
                }
                onSetEdit={(key, values) =>
                  change((d) => {
                    const sc = d.scenarios[editingId];
                    if (sc) setEdit(sc, key, values, editor);
                  })
                }
                onRevert={(key) =>
                  change((d) => {
                    const sc = d.scenarios[editingId];
                    if (sc) revertEdit(sc, key);
                  })
                }
              />
              <ArtCoverageEditor
                baseline={baseline}
                scenario={project.scenarios[editingId]}
                conflicts={scenarioConflicts(project, editingId)}
                onResolveConflict={(key, edit) =>
                  change((d) => {
                    const sc = d.scenarios[editingId];
                    if (sc) resolveConflict(sc, key, edit);
                  })
                }
                onSetEdit={(key, values) =>
                  change((d) => {
                    const sc = d.scenarios[editingId];
                    if (sc) setEdit(sc, key, values, editor);
                  })
                }
                onRevert={(key) =>
                  change((d) => {
                    const sc = d.scenarios[editingId];
                    if (sc) revertEdit(sc, key);
                  })
                }
              />
            </>
          ) : (
            <p role="status">Loading Baseline…</p>
          )}
        </section>
      )}
      {error && (
        <p role="alert" className="mt-2 rounded bg-red-50 p-2 text-red-800">
          {error}
        </p>
      )}

      <h3 className="mt-6 text-lg font-semibold">Results</h3>
      <button
        type="button"
        className="mt-1 rounded border px-3 py-1 text-sm disabled:opacity-50"
        disabled={!hasAnyResults}
        title="Results for all Scenarios (plus Impact when there are several), as CSV"
        onClick={onDownloadCsv}
      >
        Download CSV
      </button>
      {chartScenarios.length === 0 ? (
        <p className="mt-2 text-gray-600">Run a Scenario to see its Results.</p>
      ) : (
        <div className="mt-2 grid gap-6 md:grid-cols-2">
          {INDICATOR_DEFS.map((def) => (
            <IndicatorChart
              key={def.key}
              def={def}
              scenarios={chartScenarios}
              firstYear={m.firstYear}
              finalYear={m.finalYear}
              goalsBaseYear={m.goalsBaseYear}
            />
          ))}
        </div>
      )}

      {project.scenarioOrder.length > 1 && (
        <ImpactTable
          scenarios={project.scenarioOrder.flatMap((sid, i) => {
            const sc = project.scenarios[sid];
            return sc
              ? [
                  {
                    id: sid,
                    name: sc.name,
                    colourIndex: i,
                    status: statusOf(sid),
                    indicators: results[sid]?.indicators,
                  },
                ]
              : [];
          })}
          referenceId={referenceId}
          periods={defaultImpactPeriods(m.finalYear)}
          firstYear={m.firstYear}
          finalYear={m.finalYear}
        />
      )}
    </section>
  );
}
