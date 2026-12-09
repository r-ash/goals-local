import { useEffect } from 'react';

/**
 * A one-off request from the page to open an Input series in its editor (e.g. from the Conflicts
 * menu). The editor that owns the series selects it, scrolls it into view and calls `onHandled`,
 * so the request does not fire again when the editor remounts later.
 */
export interface FocusSeriesProps {
  focusSeriesKey?: string | null;
  onFocusHandled?: () => void;
}

export function useFocusSeries(
  { focusSeriesKey, onFocusHandled }: FocusSeriesProps,
  /** Selects the series if this editor owns it; returns false if it does not. */
  select: (key: string) => boolean,
): void {
  useEffect(() => {
    if (!focusSeriesKey || !select(focusSeriesKey)) return;
    onFocusHandled?.();
    // After the detail panel has rendered: its conflict panel if it has one, else the series.
    requestAnimationFrame(() => {
      const el =
        document.querySelector('[data-testid="conflict-panel"]') ??
        document.querySelector(`[data-series="${CSS.escape(focusSeriesKey)}"]`);
      el?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusSeriesKey]);
}
