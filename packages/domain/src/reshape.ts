/** Reshape rule for drag-editing an Input series (see PRD section D). Pure. */

/** A History year: up to and including the Goals base year. Always a Locked year. */
export const isHistoryYear = (year: number, goalsBaseYear: number): boolean =>
  year <= goalsBaseYear;

const round3 = (v: number): number => Math.round(v * 1000) / 1000;
const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const tidy = (v: number): number => round3(clamp01(v));

export interface ReshapeInput {
  /** One value per model year, starting at `firstYear`. */
  values: readonly number[];
  firstYear: number;
  goalsBaseYear: number;
  /** Manually locked calendar years (History years are implicitly locked). */
  lockedYears: readonly number[];
  /** Free year being dragged and its new value (0-1). */
  year: number;
  value: number;
  /** Overrides the base-year value used as the left anchor when the base year is the nearest locked year. */
  leftAnchorAtBase?: number;
}

/**
 * Drag free year Y to v. Years between the nearest locked year on the left (L) and Y interpolate
 * from value(L) to v. Years after Y interpolate to the next manually locked year R, or hold v when
 * there is none. Locked years never change. Throws when Y is locked or outside the series.
 */
export function reshapeSeries(input: ReshapeInput): number[] {
  const { values, firstYear, goalsBaseYear, year, leftAnchorAtBase } = input;
  const lastYear = firstYear + values.length - 1;
  if (year < firstYear || year > lastYear) throw new Error(`Year ${year} is outside the series`);
  if (isHistoryYear(year, goalsBaseYear))
    throw new Error(`Year ${year} is a History year and is locked`);
  const manual = new Set(input.lockedYears.filter((y) => y > goalsBaseYear));
  if (manual.has(year)) throw new Error(`Year ${year} is locked`);

  const v = tidy(input.value);
  const at = (y: number): number => values[y - firstYear] ?? 0;
  let left = goalsBaseYear;
  for (const y of manual) if (y < year && y > left) left = y;
  let right: number | undefined;
  for (const y of manual)
    if (y > year && y <= lastYear && (right === undefined || y < right)) right = y;

  const leftValue =
    left === goalsBaseYear && leftAnchorAtBase !== undefined ? leftAnchorAtBase : at(left);
  const out = [...values];
  for (let y = left + 1; y < year; y++) {
    out[y - firstYear] = tidy(leftValue + ((v - leftValue) * (y - left)) / (year - left));
  }
  out[year - firstYear] = v;
  if (right === undefined) {
    for (let y = year + 1; y <= lastYear; y++) out[y - firstYear] = v;
  } else {
    const rv = at(right);
    for (let y = year + 1; y < right; y++) {
      out[y - firstYear] = tidy(v + ((rv - v) * (y - year)) / (right - year));
    }
  }
  return out;
}
