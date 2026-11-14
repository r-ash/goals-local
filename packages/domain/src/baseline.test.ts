import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { decodeBaseline, encodeBaseline, type Baseline, type ParamValue } from './baseline';

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const golden = new Uint8Array(readFileSync(here('../test-data/small.baseline.gz')));
const expected = JSON.parse(readFileSync(here('../test-data/small.expected.json'), 'utf8')) as {
  metadata: Baseline['metadata'];
  params: Record<string, Record<string, unknown>>;
};

function toPlain(p: ParamValue): Record<string, unknown> {
  if (p.kind === 'array') return { ...p, data: Array.from(p.data) };
  return { ...p };
}

describe('Baseline format', () => {
  it('decodes the Python-encoded golden file to the expected values (cross-language)', () => {
    const b = decodeBaseline(golden);
    expect(b.metadata).toEqual(expected.metadata);
    expect(Object.keys(b.params)).toEqual(Object.keys(expected.params));
    for (const [k, v] of Object.entries(b.params)) {
      expect(toPlain(v), k).toEqual(expected.params[k]);
    }
  });

  it('preserves column-major order and exotic floats', () => {
    const b = decodeBaseline(golden);
    const cube = b.params.cube;
    expect(cube?.kind === 'array' && cube.shape).toEqual([2, 3, 4]);
    // first index fastest: element (i=1, j=0, k=0) is the 2nd stored value
    expect(cube?.kind === 'array' && cube.data[1]).toBe(0.625);
    const odd = b.params.neg_zero_and_big;
    expect(odd?.kind === 'array' && Object.is(odd.data[0], -0)).toBe(true);
    expect(odd?.kind === 'array' && odd.data[2]).toBe(5e-324);
    expect(b.params.scalar_int).toEqual({ kind: 'scalar', dtype: 'int32', value: 7 });
    expect(b.metadata.projectionName).toBe('Zanzibar café test');
  });

  it('round-trips through the TS encoder', () => {
    const b = decodeBaseline(golden);
    const again = decodeBaseline(encodeBaseline(b));
    expect(again).toEqual(b);
  });

  it('rejects garbage', () => {
    expect(() => decodeBaseline(new Uint8Array([1, 2, 3]))).toThrow(/gzipped/);
    expect(() => decodeBaseline(gzipSync(new Uint8Array(32)))).toThrow(/magic/);
  });
});
