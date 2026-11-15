import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Lock, LockOpen } from 'lucide-react';
import { isHistoryYear, reshapeSeries } from '@lf-local/domain';

/**
 * Drag-to-edit line chart for one coverage Input series (custom SVG, pointer events).
 * History years are locked for good; free years can be dragged; manually locked years stay put.
 * A drag previews live and calls `onSetEdit` once on release. Escape cancels.
 */
export interface SeriesDragChartProps {
  /** Scenario values, one per model year starting at `firstYear` (fractions, 0-1). */
  values: readonly number[];
  /** Baseline values, same layout. Drawn as a faint dashed line. */
  baseline: readonly number[];
  firstYear: number;
  finalYear: number;
  goalsBaseYear: number;
  /** Manually locked calendar years (this device only). */
  lockedYears: readonly number[];
  onToggleLock: (year: number) => void;
  /** Called with the whole reshaped series: once per drag release, or once per key press. */
  onSetEdit: (values: number[]) => void;
  /** Overrides the base-year value used as the left anchor (see `reshapeSeries`). */
  leftAnchorAtBase?: number;
  /** Years that hold no coverage (e.g. ART history given as numbers): no point, and a gap in the lines. */
  gapYears?: readonly number[];
  /** Line and point colour for free and manually locked years. */
  colour?: string;
  /** Accessible name of the chart. */
  label?: string;
}

const W = 720;
const H = 280;
const ML = 46;
const MR = 20;
const MT = 16;
const MB = 28;
const PLOT_W = W - ML - MR;
const PLOT_H = H - MT - MB;
const LONG_PRESS_MS = 500;
const GREY = '#6b7280';

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const round1 = (v: number) => Math.round(v * 1000) / 1000; // 0.1 percentage points
const pct = (v: number) => `${Math.round(v * 1000) / 10}%`;

function niceStep(yMax: number): number {
  for (const s of [0.01, 0.02, 0.05, 0.1, 0.2, 0.25]) if (yMax / s <= 6) return s;
  return 0.25;
}

interface Drag {
  year: number;
  value: number;
  preview: number[];
}

export function SeriesDragChart(props: SeriesDragChartProps) {
  const {
    values,
    baseline,
    firstYear,
    finalYear,
    goalsBaseYear,
    lockedYears,
    onToggleLock,
    onSetEdit,
    leftAnchorAtBase,
    gapYears,
    colour = '#1d4ed8',
    label = 'Coverage chart',
  } = props;
  const x0 = Math.max(2010, firstYear);
  const years: number[] = [];
  for (let y = x0; y <= finalYear; y++) years.push(y);
  const span = Math.max(1, finalYear - x0);
  const xOf = (year: number) => ML + ((year - x0) / span) * PLOT_W;
  const step = PLOT_W / span;
  const gaps = useMemo(() => new Set(gapYears ?? []), [gapYears]);
  const manual = useMemo(() => new Set(lockedYears), [lockedYears]);
  const isHist = (y: number) => isHistoryYear(y, goalsBaseYear);
  const valueAt = (arr: readonly number[], y: number) => arr[y - firstYear] ?? 0;

  const [fullScale, setFullScale] = useState(false);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [focusYear, setFocusYear] = useState<number | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const frozenMax = useRef<number | null>(null);
  const grabOffset = useRef(0);
  const startValue = useRef(0);
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pressOrigin = useRef<{ x: number; y: number } | null>(null);
  const longPressed = useRef(false);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const shown = drag ? drag.preview : values;
  let autoMax = 0.1;
  for (const y of years.filter((yr) => !gaps.has(yr)))
    autoMax = Math.max(autoMax, valueAt(values, y) * 1.2, valueAt(baseline, y));
  const autoMaxClamped = Math.min(1, Math.max(0.1, autoMax));
  // never rescale mid-drag: the axis is frozen at pointer-down
  const yMax = frozenMax.current ?? (fullScale ? 1 : autoMaxClamped);
  const yOf = (v: number) => MT + PLOT_H * (1 - v / yMax);

  const firstFree = years.find((y) => !isHist(y));
  const activeYear =
    focusYear !== null && years.includes(focusYear) && !isHist(focusYear) ? focusYear : firstFree;

  function cancelPress() {
    if (pressTimer.current) clearTimeout(pressTimer.current);
    pressTimer.current = null;
    pressOrigin.current = null;
  }
  function endDrag() {
    dragRef.current = null;
    frozenMax.current = null;
    setDrag(null);
  }
  useEffect(() => () => cancelPress(), []);

  // Escape cancels a drag in progress.
  useEffect(() => {
    if (!drag) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        cancelPress();
        endDrag();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drag !== null]); // eslint-disable-line react-hooks/exhaustive-deps

  function pointerY(e: { clientY: number }): number | null {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect || rect.height === 0) return null;
    return (e.clientY - rect.top) * (H / rect.height);
  }
  const valueFromY = (y: number) => clamp(round1(yMax * (1 - (y - MT) / PLOT_H)), 0, yMax);

  function reshape(year: number, value: number): number[] {
    return reshapeSeries({
      values,
      firstYear,
      goalsBaseYear,
      lockedYears,
      year,
      value,
      leftAnchorAtBase,
    });
  }

  function startLongPress(e: PointerEvent, year: number) {
    cancelPress();
    longPressed.current = false;
    pressOrigin.current = { x: e.clientX, y: e.clientY };
    pressTimer.current = setTimeout(() => {
      pressTimer.current = null;
      longPressed.current = true;
      endDrag();
      onToggleLock(year);
    }, LONG_PRESS_MS);
  }

  function onPointDown(e: PointerEvent<SVGGElement>, year: number) {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (e.pointerType !== 'mouse') startLongPress(e, year);
    if (isHist(year) || manual.has(year)) return;
    const py = pointerY(e);
    if (py === null) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    frozenMax.current = yMax;
    const cur = valueAt(values, year);
    startValue.current = cur;
    grabOffset.current = py - yOf(cur);
    const d = { year, value: cur, preview: [...values] };
    dragRef.current = d;
    setDrag(d);
  }

  function onPointMove(e: PointerEvent<SVGGElement>) {
    const o = pressOrigin.current;
    if (o && Math.hypot(e.clientX - o.x, e.clientY - o.y) > 8) cancelPress();
    const d = dragRef.current;
    if (!d) return;
    const py = pointerY(e);
    if (py === null) return;
    const v = valueFromY(py - grabOffset.current);
    if (v === d.value) return;
    const next = { year: d.year, value: v, preview: reshape(d.year, v) };
    dragRef.current = next;
    setDrag(next);
  }

  function onPointUp() {
    cancelPress();
    const d = dragRef.current;
    endDrag();
    if (longPressed.current) {
      longPressed.current = false;
      return;
    }
    if (d && d.value !== startValue.current) onSetEdit(d.preview);
  }

  function onPointKey(e: KeyboardEvent<SVGGElement>, year: number) {
    const free = !manual.has(year);
    if (e.key === 'l' || e.key === 'L') {
      e.preventDefault();
      onToggleLock(year);
    } else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && free) {
      e.preventDefault();
      const delta = (e.shiftKey ? 0.05 : 0.005) * (e.key === 'ArrowUp' ? 1 : -1);
      const v = clamp(round1(valueAt(values, year) + delta), 0, 1);
      if (v !== valueAt(values, year)) onSetEdit(reshape(year, v));
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      const editable = years.filter((y) => !isHist(y));
      const i = editable.indexOf(year) + (e.key === 'ArrowRight' ? 1 : -1);
      const to = editable[clamp(i, 0, editable.length - 1)];
      if (to !== undefined) {
        setFocusYear(to);
        svgRef.current?.querySelector<SVGGElement>(`[data-year="${to}"]`)?.focus();
      }
    }
  }

  /** Polyline point lists, broken at gap years. */
  const paths = (arr: readonly number[]): string[] => {
    const out: string[] = [];
    let cur: string[] = [];
    for (const y of years) {
      if (gaps.has(y)) {
        if (cur.length) out.push(cur.join(' '));
        cur = [];
      } else cur.push(`${xOf(y)},${yOf(valueAt(arr, y))}`);
    }
    if (cur.length) out.push(cur.join(' '));
    return out;
  };

  const step_ = niceStep(yMax);
  const ticks: number[] = [];
  for (let t = 0; t <= yMax + 1e-9; t += step_) ticks.push(Math.round(t * 1000) / 1000);
  const xStride = years.length > 16 ? 5 : years.length > 9 ? 2 : 1;
  const tipYear = drag?.year ?? hover ?? focusYear;
  const tip = tipYear !== null && years.includes(tipYear) ? tipYear : null;
  const hasHistory = years.some(isHist);
  const baseX = xOf(Math.min(goalsBaseYear, finalYear));

  return (
    <div data-testid="series-drag-chart" className="space-y-2">
      <div className="overflow-x-auto">
        <div className="relative" style={{ minWidth: 560 }}>
          <svg
            ref={svgRef}
            viewBox={`0 0 ${W} ${H}`}
            className="block w-full touch-none select-none"
            role="group"
            aria-label={label}
          >
            {hasHistory && (
              <g data-testid="history-band">
                <rect
                  x={ML}
                  y={MT}
                  width={Math.max(0, baseX + step / 2 - ML)}
                  height={PLOT_H}
                  fill="#e5e7eb"
                  opacity={0.7}
                />
                <text x={ML + 6} y={MT + 12} fontSize={11} fill={GREY}>
                  History
                </text>
              </g>
            )}
            {ticks.map((t) => (
              <g key={t}>
                <line x1={ML} x2={W - MR} y1={yOf(t)} y2={yOf(t)} stroke="#e5e7eb" />
                <text x={ML - 6} y={yOf(t) + 4} fontSize={11} textAnchor="end" fill={GREY}>
                  {pct(t)}
                </text>
              </g>
            ))}
            {years
              .filter((y) => y % xStride === 0 || y === finalYear)
              .map((y) => (
                <text
                  key={y}
                  x={xOf(y)}
                  y={H - MB + 16}
                  fontSize={11}
                  textAnchor="middle"
                  fill={GREY}
                >
                  {y}
                </text>
              ))}
            {paths(baseline).map((pts, i) => (
              <polyline
                key={i}
                data-testid="baseline-line"
                points={pts}
                fill="none"
                stroke="#9ca3af"
                strokeWidth={1.5}
                strokeDasharray="5 4"
                opacity={0.8}
              />
            ))}
            {paths(shown).map((pts, i) => (
              <polyline
                key={i}
                data-testid="scenario-line"
                points={pts}
                fill="none"
                stroke={colour}
                strokeWidth={2.5}
                strokeLinejoin="round"
              />
            ))}
            {years.map((y) => {
              if (gaps.has(y)) return null;
              const v = valueAt(shown, y);
              const cx = xOf(y);
              const cy = yOf(v);
              if (isHist(y)) {
                return (
                  <circle
                    key={y}
                    data-year={y}
                    data-state="history"
                    cx={cx}
                    cy={cy}
                    r={3}
                    fill="#9ca3af"
                    aria-hidden="true"
                  />
                );
              }
              const locked = manual.has(y);
              const dragging = drag?.year === y;
              return (
                <g
                  key={y}
                  data-year={y}
                  data-state={locked ? 'locked' : 'free'}
                  role="slider"
                  aria-label={`Point ${y}`}
                  aria-orientation="vertical"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(v * 1000) / 10}
                  aria-valuetext={`${y}: ${pct(v)}, ${locked ? 'locked by you' : 'free'}`}
                  tabIndex={activeYear === y ? 0 : -1}
                  style={{ cursor: locked ? 'default' : 'ns-resize', outline: 'none' }}
                  onPointerDown={(e) => onPointDown(e, y)}
                  onPointerMove={onPointMove}
                  onPointerUp={onPointUp}
                  onPointerCancel={() => {
                    cancelPress();
                    endDrag();
                  }}
                  onPointerEnter={() => setHover(y)}
                  onPointerLeave={() => setHover((h) => (h === y ? null : h))}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    onToggleLock(y);
                  }}
                  onKeyDown={(e) => onPointKey(e, y)}
                  onFocus={() => setFocusYear(y)}
                  onBlur={() => setFocusYear((f) => (f === y ? null : f))}
                >
                  <circle cx={cx} cy={cy} r={14} fill="transparent" />
                  {focusYear === y && (
                    <circle
                      cx={cx}
                      cy={cy}
                      r={11}
                      fill="none"
                      stroke={colour}
                      strokeDasharray="2 2"
                    />
                  )}
                  {locked ? (
                    <circle cx={cx} cy={cy} r={6.5} fill={colour} stroke="#fff" strokeWidth={2} />
                  ) : (
                    <circle
                      cx={cx}
                      cy={cy}
                      r={dragging || hover === y ? 8 : 5.5}
                      fill="#fff"
                      stroke={colour}
                      strokeWidth={2.5}
                    />
                  )}
                </g>
              );
            })}
            {tip !== null &&
              (() => {
                const v = valueAt(shown, tip);
                const text = `${tip}: ${pct(v)}`;
                const w = text.length * 6.6 + 14;
                const cx = clamp(xOf(tip), ML + w / 2, W - MR - w / 2);
                const above = yOf(v) > MT + 36;
                const cy = above ? yOf(v) - 30 : yOf(v) + 14;
                return (
                  <g data-testid="chart-tooltip" pointerEvents="none">
                    <rect x={cx - w / 2} y={cy} width={w} height={20} rx={4} fill="#111827" />
                    <text x={cx} y={cy + 14} fontSize={12} textAnchor="middle" fill="#fff">
                      {text}
                    </text>
                  </g>
                );
              })()}
          </svg>
          <div
            data-testid="padlock-row"
            className="relative"
            style={{ height: 28, marginTop: 2 }}
            role="group"
            aria-label="Year locks"
          >
            {years.map((y) => {
              const left = `${(xOf(y) / W) * 100}%`;
              const pos = {
                position: 'absolute' as const,
                left,
                transform: 'translateX(-50%)',
              };
              if (isHist(y)) {
                return (
                  <span
                    key={y}
                    role="img"
                    aria-label={`${y}: history, cannot be edited`}
                    data-lock="history"
                    style={pos}
                    className="inline-flex size-5 items-center justify-center text-gray-400"
                  >
                    <Lock size={11} aria-hidden="true" />
                  </span>
                );
              }
              const locked = manual.has(y);
              return (
                <button
                  key={y}
                  type="button"
                  data-lock={locked ? 'locked' : 'free'}
                  aria-pressed={locked}
                  aria-label={locked ? `Unlock ${y}` : `Lock ${y}`}
                  title={locked ? `Unlock ${y}` : `Lock ${y}`}
                  style={{ ...pos, color: locked ? colour : undefined }}
                  className={`inline-flex size-5 items-center justify-center rounded hover:bg-gray-100 ${
                    locked ? '' : 'text-gray-300 hover:text-gray-600'
                  }`}
                  onClick={() => onToggleLock(y)}
                >
                  {locked ? (
                    <Lock size={13} aria-hidden="true" />
                  ) : (
                    <LockOpen size={11} aria-hidden="true" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-600">
        <ul aria-label="Legend" className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <li className="flex items-center gap-1.5">
            <svg width="12" height="12" aria-hidden="true">
              <circle cx="6" cy="6" r="3.5" fill="#9ca3af" />
            </svg>
            History (locked, can’t change)
          </li>
          <li className="flex items-center gap-1.5">
            <svg width="14" height="14" aria-hidden="true">
              <circle cx="7" cy="7" r="5.5" fill={colour} stroke="#fff" strokeWidth="2" />
            </svg>
            Locked by you (right-click or L to unlock)
          </li>
          <li className="flex items-center gap-1.5">
            <svg width="14" height="14" aria-hidden="true">
              <circle cx="7" cy="7" r="4.5" fill="#fff" stroke={colour} strokeWidth="2.5" />
            </svg>
            Free (drag up or down)
          </li>
          <li className="flex items-center gap-1.5">
            <svg width="22" height="8" aria-hidden="true">
              <line x1="0" x2="22" y1="4" y2="4" stroke="#9ca3af" strokeDasharray="4 3" />
            </svg>
            Baseline
          </li>
        </ul>
        <label className="ml-auto flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={fullScale}
            onChange={(e) => setFullScale(e.target.checked)}
          />
          Full 0–100% scale
        </label>
      </div>
    </div>
  );
}
