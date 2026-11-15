import {
  computeImpact,
  type ImpactPeriod,
  type Indicators,
  type ResultsStatus,
} from '@lf-local/domain';
import { SCENARIO_COLOURS } from './IndicatorChart';
import { formatNumber } from '../lib/indicatorDefs';

export interface ImpactScenario {
  id: string;
  name: string;
  colourIndex: number;
  status: ResultsStatus;
  indicators: Indicators | undefined;
}

/** Impact of each non-reference Scenario vs the Reference Scenario. Blank unless both sides are current. */
export function ImpactTable(props: {
  scenarios: ImpactScenario[];
  referenceId: string;
  periods: ImpactPeriod[];
  firstYear: number;
  finalYear: number;
}) {
  const { scenarios, referenceId, firstYear, finalYear } = props;
  const periods = props.periods.filter((p) => p.from <= finalYear);
  const reference = scenarios.find((s) => s.id === referenceId);
  const others = scenarios.filter((s) => s.id !== referenceId);
  const refReady = reference?.status === 'current' && reference.indicators;
  return (
    <section aria-label="Impact" className="mt-8">
      <h3 className="text-lg font-semibold">Impact</h3>
      <p className="text-sm text-gray-600">
        Versus the Reference Scenario{reference ? ` (${reference.name})` : ''}. Positive values are
        averted; negative means the Scenario is worse.
      </p>
      {periods.length === 0 && (
        <p className="text-sm text-gray-600">
          This Project ends before {props.periods[0]?.from ?? 2026}; there is no period to compare.
        </p>
      )}
      <div className="overflow-x-auto">
        <table className="mt-2 border-collapse text-sm" data-testid="impact-table">
          <thead>
            <tr className="border-b text-left">
              <th className="pr-4">Scenario</th>
              {periods.map((p) => {
                const to = Math.min(p.to, finalYear);
                return (
                  <th key={`${p.from}-${p.to}`} colSpan={2} className="pr-4">
                    {p.from}–{to}
                  </th>
                );
              })}
            </tr>
            <tr className="border-b text-left text-xs text-gray-600">
              <th />
              {periods.flatMap((p) => [
                <th key={`i${p.from}-${p.to}`} className="pr-4">
                  Infections averted
                </th>,
                <th key={`d${p.from}-${p.to}`} className="pr-4">
                  AIDS deaths averted
                </th>,
              ])}
            </tr>
          </thead>
          <tbody>
            {others.map((s) => {
              const ready = refReady && s.status === 'current' && s.indicators;
              const note = !reference?.indicators
                ? 'Reference Scenario has no Results'
                : reference.status !== 'current'
                  ? 'Reference Scenario Results are out of date'
                  : !s.indicators
                    ? 'Run this Scenario'
                    : s.status !== 'current'
                      ? 'Results out of date'
                      : '';
              return (
                <tr key={s.id} data-testid={`impact-row-${s.id}`} className="border-b">
                  <td className="pr-4 whitespace-nowrap">
                    <span
                      aria-hidden="true"
                      className="mr-2 inline-block h-3 w-3 rounded-full"
                      style={{
                        background: SCENARIO_COLOURS[s.colourIndex % SCENARIO_COLOURS.length],
                      }}
                    />
                    {s.name}
                  </td>
                  {ready && reference?.indicators ? (
                    periods.flatMap((p) => {
                      const imp = computeImpact(
                        reference.indicators!,
                        s.indicators!,
                        p,
                        firstYear,
                        finalYear,
                      );
                      return [
                        <td key={`i${p.from}-${p.to}`} className="pr-4 tabular-nums">
                          {imp ? formatNumber(imp.infectionsAverted, 0) : '—'}
                        </td>,
                        <td key={`d${p.from}-${p.to}`} className="pr-4 tabular-nums">
                          {imp ? formatNumber(imp.deathsAverted, 0) : '—'}
                        </td>,
                      ];
                    })
                  ) : (
                    <td colSpan={periods.length * 2} className="text-gray-600">
                      — {note}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
