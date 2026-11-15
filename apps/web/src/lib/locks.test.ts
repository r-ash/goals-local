import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { _resetLocksMemory, clearLocks, getLocks, isLocked, toggleLock } from './locks';

const BASE = 2024;
beforeEach(() => {
  localStorage.clear();
  _resetLocksMemory();
});
afterEach(() => vi.restoreAllMocks());

describe('locks store', () => {
  it('toggles a year on and off', () => {
    expect(toggleLock('p', 's', 'k', 2030, BASE)).toBe(true);
    expect(getLocks('p', 's', 'k')).toEqual([2030]);
    expect(toggleLock('p', 's', 'k', 2030, BASE)).toBe(false);
    expect(getLocks('p', 's', 'k')).toEqual([]);
  });
  it('keeps years sorted and persists across fresh reads (new instance)', () => {
    toggleLock('p', 's', 'k', 2035, BASE);
    toggleLock('p', 's', 'k', 2027, BASE);
    _resetLocksMemory();
    expect(getLocks('p', 's', 'k')).toEqual([2027, 2035]);
    expect(localStorage.getItem('lf-local:locks')).toContain('2027');
  });
  it('reports history years as locked and refuses to toggle them', () => {
    expect(isLocked('p', 's', 'k', 2024, BASE)).toBe(true);
    expect(isLocked('p', 's', 'k', 2010, BASE)).toBe(true);
    expect(isLocked('p', 's', 'k', 2025, BASE)).toBe(false);
    expect(toggleLock('p', 's', 'k', 2020, BASE)).toBe(true);
    expect(getLocks('p', 's', 'k')).toEqual([]);
  });
  it('clears locks for a series only', () => {
    toggleLock('p', 's', 'k', 2030, BASE);
    toggleLock('p', 's', 'other', 2030, BASE);
    clearLocks('p', 's', 'k');
    expect(getLocks('p', 's', 'k')).toEqual([]);
    expect(getLocks('p', 's', 'other')).toEqual([2030]);
  });
  it('isolates keys per Project, Scenario and series', () => {
    toggleLock('p1', 's', 'k', 2030, BASE);
    expect(getLocks('p2', 's', 'k')).toEqual([]);
    expect(getLocks('p1', 's2', 'k')).toEqual([]);
    expect(getLocks('p1', 's', 'k2')).toEqual([]);
    expect(getLocks('p1', 's', 'k')).toEqual([2030]);
  });
  it('tolerates corrupt data', () => {
    localStorage.setItem('lf-local:locks', '{nope');
    expect(getLocks('p', 's', 'k')).toEqual([]);
    expect(toggleLock('p', 's', 'k', 2030, BASE)).toBe(true);
  });
  it('tolerates storage throwing, keeping locks for the session', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(getLocks('p', 's', 'k')).toEqual([]);
    expect(toggleLock('p', 's', 'k', 2030, BASE)).toBe(true);
    expect(getLocks('p', 's', 'k')).toEqual([2030]);
    expect(() => clearLocks('p', 's', 'k')).not.toThrow();
  });
});
