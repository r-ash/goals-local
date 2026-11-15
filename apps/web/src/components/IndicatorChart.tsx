import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { Indicators, ResultsStatus } from '@lf-local/domain';
import { chartData } from '../lib/chartData';
import { formatNumber, type IndicatorDef } from '../lib/indicatorDefs';

export const SCENARIO_COLOURS = ['#1d4ed8', '#dc2626', '#059669', '#d97706', '#7c3aed', '#0891b2'];

export interface ChartScenario {
  id: string;
  name: string;
  /** Position in the Project's Scenario order: keeps a Scenario's colour consistent across charts. */
  colourIndex: number;
  status: ResultsStatus;
  indicators: Indicators;
}

export function IndicatorChart(props: {
  def: IndicatorDef;
  scenarios: ChartScenario[];
  firstYear: number;
  finalYear: number;
  goalsBaseYear: number;
}) {
  const { def, scenarios, firstYear, finalYear, goalsBaseYear } = props;
  const series = Object.fromEntries(scenarios.map((s) => [s.id, s.indicators[def.key]]));
  const data = chartData(series, firstYear, finalYear);
  const fmt = (v: unknown) => formatNumber(v, def.digits);
  return (
    <figure aria-label={`${def.title} chart`} data-testid={def.testId}>
      <figcaption className="font-medium">{def.title}</figcaption>
      <div style={{ width: '100%', height: 260 }}>
        <ResponsiveContainer width="100%" height="100%" minWidth={200} minHeight={200}>
          <LineChart data={data} margin={{ top: 8, right: 16, bottom: 8, left: 8 }}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis
              dataKey="year"
              type="number"
              domain={[2010, finalYear]}
              tick={{ fontSize: 12 }}
            />
            <YAxis tickFormatter={fmt} width={72} tick={{ fontSize: 12 }} />
            <Tooltip formatter={fmt} />
            <Legend
              wrapperStyle={{ fontSize: 12 }}
              formatter={(value: string) => <span style={{ color: '#334155' }}>{value}</span>}
            />
            <ReferenceLine
              x={goalsBaseYear}
              stroke="#6b7280"
              strokeDasharray="4 4"
              label={{
                value: `Goals base year ${goalsBaseYear}`,
                position: 'insideTopLeft',
                fontSize: 11,
              }}
            />
            {scenarios.map((s) => (
              <Line
                key={s.id}
                dataKey={s.id}
                name={s.status === 'out-of-date' ? `${s.name} (out of date)` : s.name}
                stroke={SCENARIO_COLOURS[s.colourIndex % SCENARIO_COLOURS.length]}
                strokeDasharray={s.status === 'out-of-date' ? '6 3' : undefined}
                strokeOpacity={s.status === 'out-of-date' ? 0.6 : 1}
                dot={{ r: 2 }}
                isAnimationActive={false}
                className="indicator-line"
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="sr-only">
        <table data-testid={`${def.testId}-data`}>
          <caption>{def.title} by year</caption>
          <thead>
            <tr>
              <th scope="col">Year</th>
              {scenarios.map((s) => (
                <th key={s.id} scope="col">
                  {s.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.map((row) => (
              <tr key={row.year} data-year={row.year}>
                <th scope="row">{row.year}</th>
                {scenarios.map((s) => (
                  <td key={s.id}>{row[s.id] ?? ''}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
