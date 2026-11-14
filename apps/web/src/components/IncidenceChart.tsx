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
import type { Indicators } from '@lf-local/domain';
import { chartData, incidenceSeries } from '../lib/chartData';

export const SCENARIO_COLOURS = ['#1d4ed8', '#dc2626', '#059669', '#d97706', '#7c3aed', '#0891b2'];

export interface ChartScenario {
  id: string;
  name: string;
  indicators: Indicators;
}

export function IncidenceChart(props: {
  scenarios: ChartScenario[];
  firstYear: number;
  finalYear: number;
  goalsBaseYear: number;
}) {
  const { scenarios, firstYear, finalYear, goalsBaseYear } = props;
  if (scenarios.length === 0) {
    return <p className="mt-6 text-gray-600">Run a Scenario to see its Results.</p>;
  }
  const series = Object.fromEntries(scenarios.map((s) => [s.id, incidenceSeries(s.indicators)]));
  const data = chartData(series, firstYear, finalYear);
  return (
    <figure className="mt-6" aria-label="Incidence 15–49 chart" data-testid="incidence-chart">
      <figcaption className="font-medium">Incidence 15–49 (per 1,000)</figcaption>
      <div style={{ width: '100%', height: 320 }}>
        <ResponsiveContainer width="100%" height="100%" minWidth={200} minHeight={200}>
          <LineChart data={data} margin={{ top: 8, right: 16, bottom: 8, left: 0 }}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis dataKey="year" type="number" domain={[2010, finalYear]} />
            <YAxis />
            <Tooltip />
            <Legend />
            <ReferenceLine x={goalsBaseYear} stroke="#6b7280" strokeDasharray="4 4" />
            {scenarios.map((s, i) => (
              <Line
                key={s.id}
                dataKey={s.id}
                name={s.name}
                stroke={SCENARIO_COLOURS[i % SCENARIO_COLOURS.length]}
                dot={{ r: 2 }}
                isAnimationActive={false}
                className="incidence-line"
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}
