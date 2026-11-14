/**
 * Baseline binary format (mirrored in `services/importer/src/importer/baseline.py`).
 *
 * Layout of the *uncompressed* payload (all integers little-endian):
 *
 *   bytes 0..3    magic "LFBL"
 *   bytes 4..7    uint32 format version (currently 1)
 *   bytes 8..11   uint32 H = byte length of the JSON header
 *   bytes 12..    H bytes of ASCII JSON header, then zero padding so that the data section
 *                 starts at a multiple of 8 bytes from the start of the payload
 *   data section  concatenated buffers; each parameter's buffer starts at `offset` (relative to
 *                 the data section) and is `length` bytes long
 *
 * The whole payload is gzipped. Scalars are one-element buffers. Arrays are column-major
 * (Fortran order), little-endian Float64 / Int32 — the same layout leapfrog expects.
 */
import { gunzipSync, gzipSync } from 'fflate';

export const BASELINE_MAGIC = 'LFBL';
export const BASELINE_FORMAT_VERSION = 1;

export interface BaselineMetadata {
  country: string;
  projectionName: string;
  firstYear: number;
  finalYear: number;
  /** Calendar year of the last observed year (leapfrog `goals_base_year_idx` + firstYear). */
  goalsBaseYear: number;
  sourceFilename: string;
  importedAt: string;
  importerVersions: Record<string, string | null>;
}

export type Dtype = 'float64' | 'int32';

export type ParamValue =
  | { kind: 'scalar'; dtype: Dtype; value: number }
  | { kind: 'string'; value: string }
  | { kind: 'array'; dtype: 'float64'; shape: number[]; data: Float64Array }
  | { kind: 'array'; dtype: 'int32'; shape: number[]; data: Int32Array };

export interface Baseline {
  metadata: BaselineMetadata;
  /** Every Goals model parameter by leapfrog name. Array data is column-major. */
  params: Record<string, ParamValue>;
}

interface HeaderEntry {
  name: string;
  kind: 'scalar' | 'array' | 'string';
  dtype?: Dtype;
  shape?: number[];
  offset?: number;
  length?: number;
  value?: string;
}

const pad8 = (n: number): number => (8 - (n % 8)) % 8;

export function encodeBaseline(baseline: Baseline): Uint8Array {
  const entries: HeaderEntry[] = [];
  const chunks: Uint8Array[] = [];
  let offset = 0;
  const push = (bytes: Uint8Array) => {
    chunks.push(bytes);
    offset += bytes.byteLength;
    const pad = pad8(bytes.byteLength);
    if (pad) {
      chunks.push(new Uint8Array(pad));
      offset += pad;
    }
  };
  for (const [name, p] of Object.entries(baseline.params)) {
    if (p.kind === 'string') {
      entries.push({ name, kind: 'string', value: p.value });
      continue;
    }
    let typed: Float64Array | Int32Array;
    if (p.kind === 'scalar') {
      typed = p.dtype === 'float64' ? new Float64Array([p.value]) : new Int32Array([p.value]);
    } else {
      typed = p.data;
    }
    const bytes = new Uint8Array(typed.buffer, typed.byteOffset, typed.byteLength);
    const entry: HeaderEntry = {
      name,
      kind: p.kind,
      dtype: p.dtype,
      offset,
      length: bytes.byteLength,
    };
    if (p.kind === 'array') entry.shape = p.shape;
    entries.push(entry);
    push(bytes);
  }
  // ASCII-only JSON (escape non-ASCII like Python's ensure_ascii=True)
  const headerJson = JSON.stringify({ metadata: baseline.metadata, params: entries }).replace(
    /[\u0080-￿]/g,
    (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'),
  );
  const header = new TextEncoder().encode(headerJson);
  const prefixLen = 12 + header.byteLength;
  const total = prefixLen + pad8(prefixLen) + offset;
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  out.set(new TextEncoder().encode(BASELINE_MAGIC), 0);
  view.setUint32(4, BASELINE_FORMAT_VERSION, true);
  view.setUint32(8, header.byteLength, true);
  out.set(header, 12);
  let pos = prefixLen + pad8(prefixLen);
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.byteLength;
  }
  return gzipSync(out, { level: 6, mtime: 0 });
}

export function decodeBaseline(blob: Uint8Array): Baseline {
  let payload: Uint8Array;
  try {
    payload = gunzipSync(blob);
  } catch (e) {
    throw new Error(`Not a gzipped Baseline: ${(e as Error).message}`);
  }
  const magic = new TextDecoder().decode(payload.subarray(0, 4));
  if (magic !== BASELINE_MAGIC) throw new Error('Bad Baseline magic');
  const view = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
  const version = view.getUint32(4, true);
  if (version !== BASELINE_FORMAT_VERSION) {
    throw new Error(`Unsupported Baseline format version ${version}`);
  }
  const headerLen = view.getUint32(8, true);
  const header = JSON.parse(new TextDecoder().decode(payload.subarray(12, 12 + headerLen))) as {
    metadata: BaselineMetadata;
    params: HeaderEntry[];
  };
  const dataStart = 12 + headerLen + pad8(12 + headerLen);
  const params: Record<string, ParamValue> = {};
  for (const e of header.params) {
    if (e.kind === 'string') {
      params[e.name] = { kind: 'string', value: e.value ?? '' };
      continue;
    }
    const start = payload.byteOffset + dataStart + (e.offset ?? 0);
    // slice() copies, which also guarantees the alignment typed arrays need
    const buf = payload.buffer.slice(start, start + (e.length ?? 0));
    const dtype = e.dtype as Dtype;
    if (e.kind === 'scalar') {
      const v = dtype === 'float64' ? new Float64Array(buf)[0] : new Int32Array(buf)[0];
      params[e.name] = { kind: 'scalar', dtype, value: v ?? NaN };
    } else if (dtype === 'float64') {
      params[e.name] = { kind: 'array', dtype, shape: e.shape ?? [], data: new Float64Array(buf) };
    } else {
      params[e.name] = { kind: 'array', dtype, shape: e.shape ?? [], data: new Int32Array(buf) };
    }
  }
  return { metadata: header.metadata, params };
}
