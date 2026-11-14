// Test helper: loads fixtures/reference/<Country>.json.gz (native leapfrog-goals outputs).
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { gunzipSync } from 'fflate';
import type { Indicators } from './indicators';
import { RAW_OUTPUT_NAMES, type RawOutputs } from './model';

export const REFERENCE_DIR = resolve(import.meta.dirname, '../../../fixtures/reference');

export interface Reference {
  name: string;
  firstYear: number;
  finalYear: number;
  raw: RawOutputs;
  indicators: Indicators;
  baselineBytes: Uint8Array;
}

/** Names of fixtures that have both a reference output and the Baseline it was computed from. */
export function referenceNames(): string[] {
  if (!existsSync(REFERENCE_DIR)) return [];
  return readdirSync(REFERENCE_DIR)
    .filter((f) => f.endsWith('.json.gz'))
    .map((f) => f.replace('.json.gz', ''))
    .filter((n) => existsSync(resolve(REFERENCE_DIR, `${n}.baseline.gz`)))
    .sort();
}

export function loadReference(name: string): Reference {
  const doc = JSON.parse(
    new TextDecoder().decode(gunzipSync(readFileSync(resolve(REFERENCE_DIR, `${name}.json.gz`)))),
  ) as {
    firstYear: number;
    finalYear: number;
    raw: Record<string, { shape: number[]; data: string }>;
    indicators: Indicators;
  };
  const raw = {} as RawOutputs;
  for (const key of RAW_OUTPUT_NAMES) {
    const r = doc.raw[key];
    if (!r) throw new Error(`reference ${name} lacks ${key}`);
    const bytes = Buffer.from(r.data, 'base64');
    const data = new Float64Array(
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    );
    raw[key] = { shape: r.shape, data };
  }
  return {
    name,
    firstYear: doc.firstYear,
    finalYear: doc.finalYear,
    raw,
    indicators: doc.indicators,
    baselineBytes: new Uint8Array(readFileSync(resolve(REFERENCE_DIR, `${name}.baseline.gz`))),
  };
}
