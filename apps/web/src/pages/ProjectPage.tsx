import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useDocument } from '@automerge/automerge-repo-react-hooks';
import {
  applyScenario,
  computeIndicators,
  type BaselineDoc,
  type Indicators,
  type ProjectDoc,
} from '@lf-local/domain';
import type { AutomergeUrl } from '@automerge/automerge-repo';
import { projectUrlFromParam } from '../lib/routes';
import { decodeBaselineDoc } from '../lib/projects';
import { useRunner } from '../lib/runner';
import { IncidenceChart } from '../components/IncidenceChart';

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
  return <LoadedProject project={project} />;
}

function LoadedProject({ project }: { project: ProjectDoc }) {
  const [baselineDoc] = useDocument<BaselineDoc>(project.baselineDocUrl as AutomergeUrl);
  const runner = useRunner();
  const baseline = useMemo(
    () => (baselineDoc ? decodeBaselineDoc(baselineDoc) : undefined),
    [baselineDoc],
  );
  const [results, setResults] = useState<Record<string, Indicators>>({});
  const [running, setRunning] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const m = project.baselineMetadata;

  async function run(scenarioId: string) {
    const scenario = project.scenarios[scenarioId];
    if (!baseline || !scenario) return;
    setRunning(scenarioId);
    setError(null);
    try {
      const params = applyScenario(baseline, scenario);
      const raw = await runner.run(params, { firstYear: m.firstYear, finalYear: m.finalYear });
      setResults((r) => ({ ...r, [scenarioId]: computeIndicators(raw) }));
    } catch (e) {
      setError(`The model run failed: ${(e as Error).message}`);
    } finally {
      setRunning(null);
    }
  }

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
          return (
            <li key={sid} className="flex items-center gap-3">
              <span className="font-medium">{sc.name}</span>
              <button
                type="button"
                className="rounded bg-blue-700 px-3 py-1 text-white disabled:opacity-50"
                disabled={!baseline || running !== null}
                onClick={() => void run(sid)}
              >
                Run
              </button>
              {running === sid && <span role="status">Running…</span>}
              {results[sid] && running !== sid && (
                <span className="text-green-700">Results ready</span>
              )}
            </li>
          );
        })}
      </ul>
      {error && (
        <p role="alert" className="mt-2 rounded bg-red-50 p-2 text-red-800">
          {error}
        </p>
      )}

      <IncidenceChart
        scenarios={project.scenarioOrder.flatMap((sid) => {
          const sc = project.scenarios[sid];
          const r = results[sid];
          return sc && r ? [{ id: sid, name: sc.name, indicators: r }] : [];
        })}
        firstYear={m.firstYear}
        finalYear={m.finalYear}
        goalsBaseYear={m.goalsBaseYear}
      />
    </section>
  );
}
