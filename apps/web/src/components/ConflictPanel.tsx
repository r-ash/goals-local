import type { Edit } from '@lf-local/domain';
import type { EditConflict } from '../lib/conflicts';

const pct = (v: number): string => `${Math.round(v * 1000) / 10}%`;
const when = (iso: string): string => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
};
const MAX_ROWS = 30;

interface Row {
  label: string;
  kept: number;
  other: number;
}

/** The values that differ between two versions of a series, labelled by year (and Product). */
function diffRows(
  kept: number[],
  other: number[],
  firstYear: number,
  productLabels?: string[],
): Row[] {
  const n = productLabels ? kept.length / productLabels.length : kept.length;
  const rows: Row[] = [];
  for (let i = 0; i < Math.max(kept.length, other.length); i++) {
    const a = kept[i] ?? NaN;
    const b = other[i] ?? NaN;
    if (a === b) continue;
    const year = firstYear + (i % n);
    const label = productLabels ? `${productLabels[Math.floor(i / n)]} ${year}` : String(year);
    rows.push({ label, kept: a, other: b });
  }
  return rows;
}

/**
 * Shows a Conflict on one Input series: the version Automerge kept, each other version with a
 * diff table, and actions to adopt a version (which writes it as a new Edit, resolving the
 * Conflict).
 */
export function ConflictPanel({
  conflict,
  firstYear,
  productLabels,
  onResolve,
}: {
  conflict: EditConflict;
  firstYear: number;
  /** For PrEP product mix series: Product labels, values laid out product-major. */
  productLabels?: string[];
  onResolve: (edit: Edit) => void;
}) {
  const { kept, others } = conflict;
  return (
    <div
      data-testid="conflict-panel"
      role="group"
      aria-label="Conflict on this series"
      className="space-y-3 rounded border border-amber-400 bg-amber-50 p-3 text-sm"
    >
      <p className="font-medium">
        Conflict: two Collaborators edited this series at the same time.
      </p>
      <p data-testid="conflict-kept">
        Kept: {kept.editedBy}’s version (edited {when(kept.editedAt)})
      </p>
      <button type="button" className="rounded border px-3 py-1" onClick={() => onResolve(kept)}>
        Keep current
      </button>
      {others.map((o, i) => {
        const rows = diffRows(kept.values, o.values, firstYear, productLabels);
        return (
          <div
            key={i}
            role="group"
            aria-label={`Version by ${o.editedBy}`}
            data-testid="conflict-other"
            className="space-y-2 border-t pt-2"
          >
            <p>
              Also edited by {o.editedBy} (edited {when(o.editedAt)})
            </p>
            <div className="max-h-48 overflow-auto rounded border bg-white">
              <table className="w-full">
                <caption className="sr-only">Differences between the two versions</caption>
                <thead>
                  <tr>
                    <th className="px-2 py-1 text-left">
                      {productLabels ? 'Product, year' : 'Year'}
                    </th>
                    <th className="px-2 py-1 text-right">Kept ({kept.editedBy})</th>
                    <th className="px-2 py-1 text-right">Also ({o.editedBy})</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(0, MAX_ROWS).map((r) => (
                    <tr key={r.label}>
                      <td className="px-2 py-1">{r.label}</td>
                      <td className="px-2 py-1 text-right">{pct(r.kept)}</td>
                      <td className="px-2 py-1 text-right">{pct(r.other)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {rows.length > MAX_ROWS && <p>…and {rows.length - MAX_ROWS} more differing values.</p>}
            <button
              type="button"
              className="rounded bg-blue-700 px-3 py-1 text-white"
              onClick={() => onResolve(o)}
            >
              Use this version
            </button>
          </div>
        );
      })}
    </div>
  );
}

/** Small badge for a series button. */
export function ConflictBadge() {
  return (
    <span
      data-testid="series-conflict"
      className="ml-2 rounded bg-red-100 px-1 text-xs text-red-900"
    >
      conflict
    </span>
  );
}
