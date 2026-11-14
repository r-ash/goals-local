import { describe, expect, it } from 'vitest';
import { inputHash, resultsStatus } from './results';
import type { Edit } from './project';

const edit = (values: number[], by = 'a'): Edit => ({ values, editedBy: by, editedAt: 't' });

describe('inputHash', () => {
  it('is stable for equal inputs, regardless of key order or Edit metadata', () => {
    const a = { edits: { x: edit([1, 2]), y: edit([3]) } };
    const b = { edits: { y: edit([3], 'someone else'), x: edit([1, 2]) } };
    expect(inputHash('b1', a)).toBe(inputHash('b1', b));
  });
  it('changes when an Edit value, an Edit key, or the Baseline changes', () => {
    const base = inputHash('b1', { edits: { x: edit([1, 2]) } });
    expect(inputHash('b1', { edits: { x: edit([1, 2.0001]) } })).not.toBe(base);
    expect(inputHash('b1', { edits: { z: edit([1, 2]) } })).not.toBe(base);
    expect(inputHash('b2', { edits: { x: edit([1, 2]) } })).not.toBe(base);
    expect(inputHash('b1', { edits: {} })).not.toBe(base);
  });
});

describe('resultsStatus', () => {
  it('derives none / current / out-of-date', () => {
    expect(resultsStatus('h1', undefined)).toBe('none');
    expect(resultsStatus('h1', 'h1')).toBe('current');
    expect(resultsStatus('h2', 'h1')).toBe('out-of-date');
  });
});
