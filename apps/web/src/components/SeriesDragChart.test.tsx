import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { reshapeSeries } from '@lf-local/domain';
import { SeriesDragChart } from './SeriesDragChart';
import '@testing-library/jest-dom/vitest';

const FIRST = 2020;
const FINAL = 2030;
const BASE = 2024;
const MT = 16;
const PLOT_H = 236;
const H = 280;
// 2020-2024 history at 5%, then 5% held; yMax is 10% (the 10% floor).
const VALUES = Array.from({ length: 11 }, () => 0.05);
const yFor = (v: number, yMax = 0.1) => MT + PLOT_H * (1 - v / yMax);

/** jsdom has no layout: give the chart a 1:1 box so clientY is the viewBox y. */
function mockRect() {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
    () =>
      ({ top: 0, left: 0, width: 720, height: H, right: 720, bottom: H, x: 0, y: 0 }) as DOMRect,
  );
}

/** jsdom lacks PointerEvent: dispatch MouseEvents with pointer event names (React listens by name). */
function ptr(el: Element, type: string, init: MouseEventInit & { pointerType?: string } = {}) {
  const e = new MouseEvent(type, { bubbles: true, cancelable: true, ...init });
  Object.defineProperty(e, 'pointerId', { value: 1 });
  Object.defineProperty(e, 'pointerType', { value: init.pointerType ?? 'mouse' });
  fireEvent(el, e);
}
const point = (year: number) => document.querySelector(`[data-year="${year}"]`)!;

function renderChart(
  extra: Partial<React.ComponentProps<typeof SeriesDragChart>> = {},
  locked: number[] = [],
) {
  const onSetEdit = vi.fn();
  const onToggleLock = vi.fn();
  const utils = render(
    <SeriesDragChart
      values={VALUES}
      baseline={VALUES}
      firstYear={FIRST}
      finalYear={FINAL}
      goalsBaseYear={BASE}
      lockedYears={locked}
      onToggleLock={onToggleLock}
      onSetEdit={onSetEdit}
      {...extra}
    />,
  );
  return { onSetEdit, onToggleLock, ...utils };
}

beforeEach(() => mockRect());
afterEach(() => vi.restoreAllMocks());

describe('SeriesDragChart', () => {
  it('drag a free point: live preview, one onSetEdit on release matching reshapeSeries', () => {
    const { onSetEdit } = renderChart();
    const p = point(2028);
    ptr(p, 'pointerdown', { clientX: 0, clientY: yFor(0.05) });
    ptr(p, 'pointermove', { clientY: yFor(0.07) });
    ptr(p, 'pointermove', { clientY: yFor(0.08) });
    expect(onSetEdit).not.toHaveBeenCalled();
    expect(screen.getByRole('slider', { name: 'Point 2028' })).toHaveAttribute(
      'aria-valuenow',
      '8',
    );
    ptr(p, 'pointerup', { clientY: yFor(0.08) });
    expect(onSetEdit).toHaveBeenCalledTimes(1);
    const expected = reshapeSeries({
      values: VALUES,
      firstYear: FIRST,
      goalsBaseYear: BASE,
      lockedYears: [],
      year: 2028,
      value: 0.08,
    });
    expect(onSetEdit.mock.calls[0]![0]).toEqual(expected);
  });

  it('honours manual locks when reshaping', () => {
    const vals = [...VALUES];
    vals[2027 - FIRST] = 0.07;
    const { onSetEdit } = renderChart({ values: vals }, [2027]);
    const p = point(2029);
    ptr(p, 'pointerdown', { clientY: yFor(0.05) });
    ptr(p, 'pointermove', { clientY: yFor(0.09) });
    ptr(p, 'pointerup', {});
    const out = onSetEdit.mock.calls[0]![0] as number[];
    expect(out[2027 - FIRST]).toBe(0.07);
    expect(out[2028 - FIRST]).toBeCloseTo(0.08, 3);
    expect(out[2030 - FIRST]).toBe(0.09);
  });

  it('a click without movement does not save', () => {
    const { onSetEdit } = renderChart();
    const p = point(2028);
    ptr(p, 'pointerdown', { clientY: yFor(0.05) });
    ptr(p, 'pointerup', {});
    expect(onSetEdit).not.toHaveBeenCalled();
  });

  it('cannot drag a history point or a manually locked point', () => {
    const { onSetEdit } = renderChart({}, [2027]);
    const hist = point(2022);
    expect(hist).not.toHaveAttribute('role', 'slider');
    ptr(hist, 'pointerdown', { clientY: yFor(0.05) });
    ptr(hist, 'pointermove', { clientY: yFor(0.09) });
    ptr(hist, 'pointerup', {});
    const locked = point(2027);
    ptr(locked, 'pointerdown', { clientY: yFor(0.05) });
    ptr(locked, 'pointermove', { clientY: yFor(0.09) });
    ptr(locked, 'pointerup', {});
    expect(onSetEdit).not.toHaveBeenCalled();
  });

  it('Escape cancels a drag', () => {
    const { onSetEdit } = renderChart();
    const p = point(2028);
    ptr(p, 'pointerdown', { clientY: yFor(0.05) });
    ptr(p, 'pointermove', { clientY: yFor(0.09) });
    fireEvent.keyDown(window, { key: 'Escape' });
    ptr(p, 'pointerup', {});
    expect(onSetEdit).not.toHaveBeenCalled();
    expect(screen.getByRole('slider', { name: 'Point 2028' })).toHaveAttribute(
      'aria-valuenow',
      '5',
    );
  });

  it('padlock buttons reflect lock state with aria-pressed; history padlocks are not buttons', async () => {
    function Harness() {
      const [locked, setLocked] = useState<number[]>([]);
      return (
        <SeriesDragChart
          values={VALUES}
          baseline={VALUES}
          firstYear={FIRST}
          finalYear={FINAL}
          goalsBaseYear={BASE}
          lockedYears={locked}
          onToggleLock={(y) =>
            setLocked((l) => (l.includes(y) ? l.filter((x) => x !== y) : [...l, y]))
          }
          onSetEdit={() => {}}
        />
      );
    }
    render(<Harness />);
    const lock = screen.getByRole('button', { name: 'Lock 2027' });
    expect(lock).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(lock);
    const unlock = screen.getByRole('button', { name: 'Unlock 2027' });
    expect(unlock).toHaveAttribute('aria-pressed', 'true');
    expect(point(2027)).toHaveAttribute('data-state', 'locked');
    await userEvent.click(unlock);
    expect(point(2027)).toHaveAttribute('data-state', 'free');
    expect(
      screen.getByRole('img', { name: '2023: history, cannot be edited' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /2023/ })).toBeNull();
  });

  it('right-click toggles a lock and suppresses the context menu', () => {
    const { onToggleLock } = renderChart();
    const notPrevented = fireEvent.contextMenu(point(2027));
    expect(notPrevented).toBe(false);
    expect(onToggleLock).toHaveBeenCalledWith(2027);
  });

  it('long-press on touch toggles a lock instead of saving', () => {
    vi.useFakeTimers();
    try {
      const { onToggleLock, onSetEdit } = renderChart();
      const p = point(2027);
      ptr(p, 'pointerdown', { clientX: 5, clientY: yFor(0.05), pointerType: 'touch' });
      vi.advanceTimersByTime(600);
      ptr(p, 'pointerup', { pointerType: 'touch' });
      expect(onToggleLock).toHaveBeenCalledWith(2027);
      expect(onSetEdit).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('ArrowUp changes the value by 0.5% (Shift: 5%) and L toggles the lock', async () => {
    const { onSetEdit, onToggleLock } = renderChart();
    const p = screen.getByRole('slider', { name: 'Point 2028' });
    p.focus();
    await userEvent.keyboard('{ArrowUp}');
    expect(onSetEdit).toHaveBeenCalledTimes(1);
    expect((onSetEdit.mock.calls[0]![0] as number[])[2028 - FIRST]).toBeCloseTo(0.055, 3);
    await userEvent.keyboard('{Shift>}{ArrowUp}{/Shift}');
    expect((onSetEdit.mock.calls[1]![0] as number[])[2028 - FIRST]).toBeCloseTo(0.1, 3);
    await userEvent.keyboard('l');
    expect(onToggleLock).toHaveBeenCalledWith(2028);
  });

  it('keyboard cannot move a manually locked point', async () => {
    const { onSetEdit } = renderChart({}, [2028]);
    screen.getByRole('slider', { name: 'Point 2028' }).focus();
    await userEvent.keyboard('{ArrowUp}');
    expect(onSetEdit).not.toHaveBeenCalled();
  });

  it('labels the History band and explains the three states in a legend', () => {
    renderChart();
    expect(screen.getByTestId('history-band')).toHaveTextContent('History');
    const legend = screen.getByRole('list', { name: 'Legend' });
    expect(legend).toHaveTextContent(/History/);
    expect(legend).toHaveTextContent(/Locked by you/);
    expect(legend).toHaveTextContent(/Free/);
  });
});
