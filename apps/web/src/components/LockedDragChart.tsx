import type { Baseline } from '@lf-local/domain';
import { SeriesDragChart } from './SeriesDragChart';
import { useLocks } from '../lib/locks';

/** The drag chart for one series, wired to this device's manual locks for it. */
export function LockedDragChart(props: {
  metadata: Baseline['metadata'];
  values: readonly number[];
  baselineValues: readonly number[];
  seriesKey: string;
  projectId: string;
  scenarioId: string;
  colour?: string;
  label: string;
  gapYears?: readonly number[];
  leftAnchorAtBase?: number;
  /** Returns an error message, or null when the Edit was saved. */
  onCommit: (values: number[]) => string | null;
  onError: (message: string | null) => void;
}) {
  const m = props.metadata;
  const { locks, toggle } = useLocks(
    props.projectId,
    props.scenarioId,
    props.seriesKey,
    m.goalsBaseYear,
  );
  return (
    <SeriesDragChart
      values={props.values}
      baseline={props.baselineValues}
      firstYear={m.firstYear}
      finalYear={m.finalYear}
      goalsBaseYear={m.goalsBaseYear}
      lockedYears={locks}
      onToggleLock={toggle}
      onSetEdit={(v) => props.onError(props.onCommit(v))}
      colour={props.colour}
      label={props.label}
      gapYears={props.gapYears}
      leftAnchorAtBase={props.leftAnchorAtBase}
    />
  );
}
