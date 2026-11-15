import { describe, expect, it } from 'vitest';
import { generateName, NAME_ADJECTIVES, NAME_ANIMALS } from './names';

describe('generateName', () => {
  it('has the adjective_animal format, always', () => {
    for (let i = 0; i < 500; i++) expect(generateName()).toMatch(/^[a-z]+_[a-z]+$/);
  });
  it('is deterministic given a random source, and reaches both ends of the lists', () => {
    expect(generateName(() => 0)).toBe(`${NAME_ADJECTIVES[0]}_${NAME_ANIMALS[0]}`);
    expect(generateName(() => 0.9999999)).toBe(`${NAME_ADJECTIVES.at(-1)}_${NAME_ANIMALS.at(-1)}`);
    const seq = [0.5, 0.25];
    let i = 0;
    const a = generateName(() => seq[i++ % 2]!);
    i = 0;
    expect(generateName(() => seq[i++ % 2]!)).toBe(a);
  });
  it('has about 60 words in each list, lowercase letters only, no duplicates', () => {
    for (const list of [NAME_ADJECTIVES, NAME_ANIMALS]) {
      expect(list.length).toBeGreaterThanOrEqual(60);
      expect(new Set(list).size).toBe(list.length);
      for (const w of list) expect(w).toMatch(/^[a-z]+$/);
    }
  });
});
