import { describe, expect, it } from 'vitest';
import { encodeChangeMessage, parseChangeMessage } from './changeMessage';

describe('change message', () => {
  it('round-trips with and without an action', () => {
    expect(parseChangeMessage(encodeChangeMessage('wandering_wombat'))).toEqual({
      v: 1,
      by: 'wandering_wombat',
    });
    expect(parseChangeMessage(encodeChangeMessage('a_b', 'resolve-conflict'))).toEqual({
      v: 1,
      by: 'a_b',
      action: 'resolve-conflict',
    });
  });
  it('tolerates missing or invalid messages', () => {
    for (const bad of [
      undefined,
      null,
      '',
      'not json',
      '42',
      'null',
      '{"v":2,"by":"x"}',
      '{"v":1}',
    ]) {
      expect(parseChangeMessage(bad)).toBeNull();
    }
  });
});
