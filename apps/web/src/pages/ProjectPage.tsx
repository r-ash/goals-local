import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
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
  seriesLabel,
  type BaselineDoc,
  type Indicators,
  type ProjectDoc,
  type Edit,
  type ResultsStatus,
} from '@lf-local/domain';
import type { AutomergeUrl } from '@automerge/automerge-repo';
import { projectUrlFromParam } from '../lib/routes';
import { decodeBaselineDoc, registerProject } from '../lib/projects';
import { useDisplayName } from '../lib/displayName';
import { changeProject, type ProjectChangeFn } from '../lib/projectChange';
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
import { EditorBoundary } from '../components/EditorBoundary';
import { HistoryBlade } from '../components/HistoryBlade';
import { clearLocks } from '../lib/locks';
import { ScenarioSidebarItem } from '../components/ScenarioSidebarItem';
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
  IconButton,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '../components/ui';
import { FileDown, History, Play, Plus, Share2, TriangleAlert } from 'lucide-react';
import {
  inputTabForSeries,
  loadTabs,
  saveTabs,
  type InputTab,
  type MainTab,
  type TabMemory,
} from '../lib/tabMemory';

export function ProjectPage() {
  const { id = '' } = useParams();
  const url = projectUrlFromParam(id);
  const [project, changeDoc] = useDocument<ProjectDoc>(url);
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
  return <LoadedProject project={project} projectId={id} change={changeDoc} />;
}

interface ScenarioResults {
  inputHash: string;
  indicators: Indicators;
}

function LoadedProject({
  project,
  projectId,
  change: changeDoc,
}: {
  project: ProjectDoc;
  projectId: string;
  change: ProjectChangeFn;
}) {
  const [hidden, setHidden] = useState<string[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  /** An Input series to open in its editor (from the Conflicts menu), until the editor has. */
  const [focus, setFocus] = useState<{ scenarioId: string; key: string } | null>(null);
  const [tabs, setTabs] = useState(loadTabs);
  const updateTabs = (patch: Partial<TabMemory>) =>
    setTabs((t) => {
      const next = { ...t, ...patch };
      saveTabs(next);
      return next;
    });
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
  const change = (fn: (d: ProjectDoc) => void, action?: string) =>
    changeProject(changeDoc, editor, fn, action);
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
  const activeId =
    selectedId && project.scenarios[selectedId] ? selectedId : project.scenarioOrder[0];
  const active = activeId ? project.scenarios[activeId] : undefined;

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

  const editorProps = (scenarioId: string) => ({
    focusSeriesKey: focus?.scenarioId === scenarioId ? focus.key : null,
    onFocusHandled: () => setFocus(null),
    conflicts: scenarioConflicts(project, scenarioId),
    onResolveConflict: (key: string, edit: Edit) =>
      change((d) => {
        const sc = d.scenarios[scenarioId];
        if (sc) resolveConflict(sc, key, edit);
      }, 'resolve-conflict'),
    onSetEdit: (key: string, values: number[]) =>
      change((d) => {
        const sc = d.scenarios[scenarioId];
        if (sc) setEdit(sc, key, values, editor);
      }),
    onRevert: (key: string) => {
      clearLocks(projectId, scenarioId, key); // this device's manual locks go with the Edit
      change((d) => {
        const sc = d.scenarios[scenarioId];
        if (sc) revertEdit(sc, key);
      }, 'revert-edit');
    },
  });

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <div className="min-w-0">
          <h2 className="truncate text-xl font-semibold" title={project.name}>
            {project.name}
          </h2>
          <p className="text-sm text-slate-600">
            Years {m.firstYear}–{m.finalYear} · Goals base year {m.goalsBaseYear}
          </p>
        </div>
        <div className="ml-auto flex items-center gap-1">
          {conflicts.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="secondary"
                  size="sm"
                  data-testid="conflicts-badge"
                  className="mr-2 border-red-300 bg-red-50 text-red-900 hover:bg-red-100"
                >
                  <TriangleAlert size={14} aria-hidden="true" /> Conflicts ({conflicts.length})
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" aria-label="Conflicts">
                <DropdownMenuLabel>Go to the Input series</DropdownMenuLabel>
                {conflicts.map((c) => (
                  <DropdownMenuItem
                    key={`${c.scenarioId}/${c.seriesKey}`}
                    onSelect={() => {
                      setSelectedId(c.scenarioId);
                      updateTabs({ main: 'inputs', input: inputTabForSeries(c.seriesKey) });
                      setFocus({ scenarioId: c.scenarioId, key: c.seriesKey });
                    }}
                  >
                    {project.scenarios[c.scenarioId]?.name ?? c.scenarioId} —{' '}
                    {seriesLabel(c.seriesKey)}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          <IconButton
            label="Share link"
            icon={<Share2 size={18} />}
            aria-expanded={sharing}
            onClick={() => setSharing(!sharing)}
          />
          <IconButton
            label="Download Project file"
            icon={<FileDown size={18} />}
            onClick={() => void onDownloadFile()}
          />
          <IconButton
            label="History"
            icon={<History size={18} />}
            aria-expanded={historyOpen}
            onClick={() => setHistoryOpen(true)}
          />
        </div>
      </div>
      <HistoryBlade
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        project={project}
        baseline={baseline}
      />
      {fileError && (
        <p role="alert" className="text-sm text-red-800">
          {fileError}
        </p>
      )}
      {sharing && (
        <div
          className="rounded-lg border border-slate-200 bg-white p-3 text-sm"
          aria-label="Share this Project"
        >
          <label htmlFor="share-link">Anyone with this link can view and edit this Project.</label>
          <div className="mt-1 flex gap-2">
            <input
              id="share-link"
              readOnly
              className="w-full rounded border border-slate-300 px-2 py-1"
              value={shareLink(projectId)}
              onFocus={(e) => e.currentTarget.select()}
            />
            <Button
              size="sm"
              onClick={() => void navigator.clipboard?.writeText(shareLink(projectId))}
            >
              Copy
            </Button>
          </div>
          <p className="mt-1 text-slate-600">
            Changes sync through the server whenever you are online. The link needs the Project to
            have synced at least once.
          </p>
        </div>
      )}

      <div className="grid items-start gap-5 min-[900px]:grid-cols-[19rem_minmax(0,1fr)]">
        <aside className="rounded-lg border border-slate-200 bg-white p-3">
          <h3 className="px-1 pb-2 text-sm font-semibold text-slate-700">Scenarios</h3>
          <ul aria-label="Scenarios" className="space-y-1">
            {project.scenarioOrder.map((sid, i) => {
              const sc = project.scenarios[sid];
              if (!sc) return null;
              return (
                <ScenarioSidebarItem
                  key={sid}
                  id={sid}
                  scenario={sc}
                  colour={SCENARIO_COLOURS[i % SCENARIO_COLOURS.length]!}
                  selected={sid === activeId}
                  isReference={sid === referenceId}
                  isOnly={project.scenarioOrder.length <= 1}
                  status={statusOf(sid)}
                  running={running.includes(sid)}
                  runDisabled={!baseline || busy}
                  conflictCount={scenarioConflicts(project, sid).length}
                  sourceFilename={m.sourceFilename}
                  onSelect={() => setSelectedId(sid)}
                  onRun={() => void run(sid)}
                  onRename={(name) =>
                    change((d) => renameScenario(d, sid, name), 'rename-scenario')
                  }
                  onDuplicate={() =>
                    change((d) => void duplicateScenario(d, sid), 'duplicate-scenario')
                  }
                  onSetReference={() =>
                    change((d) => setReferenceScenario(d, sid), 'set-reference')
                  }
                  onDelete={() => change((d) => deleteScenario(d, sid), 'delete-scenario')}
                />
              );
            })}
          </ul>
          <div className="mt-3 flex flex-col gap-2 border-t border-slate-200 pt-3">
            <Button
              size="sm"
              onClick={() =>
                change((d) => void addScenario(d, `Scenario ${d.scenarioOrder.length + 1}`))
              }
            >
              <Plus size={14} aria-hidden="true" /> New Scenario
            </Button>
            {(project.scenarioOrder.length > 1 || anyOutOfDate) && (
              <Button
                size="sm"
                variant="secondary"
                className="border-blue-300 text-blue-800"
                disabled={!baseline || busy}
                onClick={() => void runAllOutOfDate()}
              >
                <Play size={14} aria-hidden="true" /> Run all out-of-date
              </Button>
            )}
          </div>
        </aside>

        <div className="min-w-0">
          {error && (
            <p role="alert" className="mb-3 rounded bg-red-50 p-2 text-red-800">
              {error}
            </p>
          )}
          <Tabs
            value={tabs.main}
            onValueChange={(v) => updateTabs({ main: v as MainTab })}
            className="rounded-lg border border-slate-200 bg-white p-4"
          >
            <TabsList aria-label="Project sections">
              <TabsTrigger value="inputs">Inputs</TabsTrigger>
              <TabsTrigger value="results">Results</TabsTrigger>
            </TabsList>

            {/* Kept mounted so the selected series survives a visit to Results. */}
            <TabsContent value="inputs" forceMount className="data-[state=inactive]:hidden">
              {active && activeId ? (
                <div className="@container">
                  <p className="text-sm text-slate-600">
                    Editing Scenario “{active.name}”. Run it again after an Edit to refresh its
                    Results.
                  </p>
                  {baseline ? (
                    <Tabs
                      value={tabs.input}
                      onValueChange={(v) => updateTabs({ input: v as InputTab })}
                      className="mt-3"
                    >
                      <TabsList aria-label="Interventions">
                        <TabsTrigger value="prep-coverage">PrEP coverage</TabsTrigger>
                        <TabsTrigger value="prep-mix">PrEP product mix</TabsTrigger>
                        <TabsTrigger value="art-coverage">ART coverage</TabsTrigger>
                      </TabsList>
                      <TabsContent value="prep-coverage">
                        <EditorBoundary label="PrEP coverage" key={activeId}>
                          <PrepCoverageEditor
                            baseline={baseline}
                            scenario={active}
                            projectId={projectId}
                            scenarioId={activeId}
                            colour={
                              SCENARIO_COLOURS[
                                Math.max(0, project.scenarioOrder.indexOf(activeId)) %
                                  SCENARIO_COLOURS.length
                              ]
                            }
                            {...editorProps(activeId)}
                          />
                        </EditorBoundary>
                      </TabsContent>
                      <TabsContent value="prep-mix">
                        <EditorBoundary label="PrEP product mix" key={activeId}>
                          <PrepMixEditor
                            baseline={baseline}
                            scenario={active}
                            {...editorProps(activeId)}
                          />
                        </EditorBoundary>
                      </TabsContent>
                      <TabsContent value="art-coverage">
                        <EditorBoundary label="ART coverage" key={activeId}>
                          <ArtCoverageEditor
                            baseline={baseline}
                            scenario={active}
                            projectId={projectId}
                            scenarioId={activeId}
                            colour={
                              SCENARIO_COLOURS[
                                Math.max(0, project.scenarioOrder.indexOf(activeId)) %
                                  SCENARIO_COLOURS.length
                              ]
                            }
                            {...editorProps(activeId)}
                          />
                        </EditorBoundary>
                      </TabsContent>
                    </Tabs>
                  ) : (
                    <p role="status" className="mt-3">
                      Loading Baseline…
                    </p>
                  )}
                </div>
              ) : null}
            </TabsContent>

            <TabsContent value="results">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <fieldset className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1">
                  <legend className="sr-only">Scenarios shown in the charts</legend>
                  <span className="text-sm text-slate-600">Show in charts:</span>
                  {project.scenarioOrder.map((sid, i) => {
                    const sc = project.scenarios[sid];
                    if (!sc) return null;
                    return (
                      <label key={sid} className="flex items-center gap-1.5 text-sm">
                        <input
                          type="checkbox"
                          aria-label={`Show ${sc.name} in charts`}
                          checked={!hidden.includes(sid)}
                          onChange={(e) =>
                            setHidden((h) =>
                              e.target.checked ? h.filter((x) => x !== sid) : [...h, sid],
                            )
                          }
                        />
                        <span
                          aria-hidden="true"
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ background: SCENARIO_COLOURS[i % SCENARIO_COLOURS.length] }}
                        />
                        {sc.name}
                      </label>
                    );
                  })}
                </fieldset>
                <IconButton
                  label="Download CSV"
                  icon={<FileDown size={18} />}
                  variant="secondary"
                  disabled={!hasAnyResults}
                  onClick={onDownloadCsv}
                />
              </div>
              {chartScenarios.length === 0 ? (
                <p className="mt-3 text-slate-600">Run a Scenario to see its Results.</p>
              ) : (
                <div className="mt-3 grid gap-6 md:grid-cols-2">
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
            </TabsContent>
          </Tabs>
        </div>
      </div>
    </section>
  );
}
