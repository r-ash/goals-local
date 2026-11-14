import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useDocument } from '@automerge/automerge-repo-react-hooks';
import {
  applyScenario,
  computeIndicators,
  inputHash,
  resultsStatus,
  type BaselineDoc,
  type Indicators,
  type ProjectDoc,
  type ResultsStatus,
} from '@lf-local/domain';
import type { AutomergeUrl } from '@automerge/automerge-repo';
import { projectUrlFromParam } from '../lib/routes';
import { decodeBaselineDoc } from '../lib/projects';
import { useRunner } from '../lib/runner';
import { useResultsCache } from '../lib/resultsCache';
import { INDICATOR_DEFS } from '../lib/indicatorDefs';
import { IndicatorChart, type ChartScenario } from '../components/IndicatorChart';

export function ProjectPage() {
  const { id = '' } = useParams();
  const url = projectUrlFromParam(id);
  const [project] = useDocument<ProjectDoc>(url);
  if (!project) {
    return (
      <p role="status" className="text-gray-600">
        Loading Project…
      </p>
    );
  }
  return <LoadedProject project={project} projectId={id} />;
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

function LoadedProject({ project, projectId }: { project: ProjectDoc; projectId: string }) {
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

  const busy = running.length > 0;
  const anyOutOfDate = project.scenarioOrder.some((sid) => statusOf(sid) === 'out-of-date');
  const chartScenarios: ChartScenario[] = project.scenarioOrder.flatMap((sid, i) => {
    const sc = project.scenarios[sid];
    const r = results[sid];
    return sc && r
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
      <p className="text-sm text-gray-600">
        Years {m.firstYear}–{m.finalYear} · Goals base year {m.goalsBaseYear}
      </p>

      <ul aria-label="Scenarios" className="mt-4 space-y-2">
        {project.scenarioOrder.map((sid) => {
          const sc = project.scenarios[sid];
          if (!sc) return null;
          const status = statusOf(sid);
          return (
            <li key={sid} className="flex flex-wrap items-center gap-3">
              <span className="font-medium">{sc.name}</span>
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
            </li>
          );
        })}
      </ul>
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
      {error && (
        <p role="alert" className="mt-2 rounded bg-red-50 p-2 text-red-800">
          {error}
        </p>
      )}

      <h3 className="mt-6 text-lg font-semibold">Results</h3>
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
    </section>
  );
}
