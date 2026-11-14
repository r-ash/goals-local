import {
  RAW_OUTPUT_NAMES,
  type ModelYears,
  type ParamValue,
  type RawOutputs,
  type RawOutputName,
} from '@lf-local/domain';

/** The subset of the Emscripten module (see ../cpp/lf_wasm.cpp, ../build.sh) we use. */
export interface GoalsWasmModule {
  HEAPU8: Uint8Array;
  HEAPF64: Float64Array;
  _malloc(bytes: number): number;
  _free(ptr: number): void;
  _lf_reset(): void;
  _lf_set_scalar(name: number, value: number, isInt: number): void;
  _lf_set_string(name: number, value: number): void;
  _lf_set_f64(name: number, data: number, length: number): void;
  _lf_set_i32(name: number, data: number, length: number): void;
  _lf_run(firstYear: number, finalYear: number): number;
  _lf_error(): number;
  _lf_output_ptr(name: number): number;
  _lf_output_rank(name: number): number;
  _lf_output_dim(name: number, axis: number): number;
  UTF8ToString(ptr: number): string;
  stringToUTF8(str: string, ptr: number, maxBytes: number): void;
  lengthBytesUTF8(str: string): number;
}

export type GoalsModuleFactory = () => Promise<GoalsWasmModule>;

/** Loads the Emscripten module built by `pnpm build:wasm`. */
export const loadGoalsModule: GoalsModuleFactory = async () => {
  // @ts-expect-error build output has no types (and does not exist until `pnpm build:wasm`)
  const mod = await import('../build/lf_goals.mjs');
  return (await mod.default()) as GoalsWasmModule;
};

/** Runs the Goals model inside one WASM instance. Not re-entrant, but reusable across runs. */
export class GoalsModel {
  constructor(private readonly m: GoalsWasmModule) {}

  static async create(factory: GoalsModuleFactory = loadGoalsModule): Promise<GoalsModel> {
    return new GoalsModel(await factory());
  }

  private cstr(s: string): number {
    const n = this.m.lengthBytesUTF8(s) + 1;
    const ptr = this.m._malloc(n);
    this.m.stringToUTF8(s, ptr, n);
    return ptr;
  }

  private withBytes(view: ArrayBufferView, fn: (ptr: number) => void): void {
    const ptr = this.m._malloc(Math.max(view.byteLength, 1));
    try {
      this.m.HEAPU8.set(new Uint8Array(view.buffer, view.byteOffset, view.byteLength), ptr);
      fn(ptr);
    } finally {
      this.m._free(ptr);
    }
  }

  /** Equivalent to Python `run_goals(params, output_years=range(first, final + 1))`. */
  run(params: Record<string, ParamValue>, years: ModelYears): RawOutputs {
    const m = this.m;
    m._lf_reset();
    for (const [name, p] of Object.entries(params)) {
      const namePtr = this.cstr(name);
      try {
        if (p.kind === 'scalar') {
          m._lf_set_scalar(namePtr, p.value, p.dtype === 'int32' ? 1 : 0);
        } else if (p.kind === 'string') {
          const v = this.cstr(p.value);
          try {
            m._lf_set_string(namePtr, v);
          } finally {
            m._free(v);
          }
        } else if (p.dtype === 'float64') {
          this.withBytes(p.data, (ptr) => m._lf_set_f64(namePtr, ptr, p.data.length));
        } else {
          this.withBytes(p.data, (ptr) => m._lf_set_i32(namePtr, ptr, p.data.length));
        }
      } finally {
        m._free(namePtr);
      }
    }
    const status = m._lf_run(years.firstYear, years.finalYear);
    if (status !== 0) {
      const msg = m.UTF8ToString(m._lf_error());
      m._lf_reset();
      throw new Error(`Goals model failed: ${msg}`);
    }
    const out = {} as RawOutputs;
    for (const name of RAW_OUTPUT_NAMES) out[name] = this.readOutput(name);
    m._lf_reset(); // free model memory between runs
    return out;
  }

  private readOutput(name: RawOutputName) {
    const m = this.m;
    const namePtr = this.cstr(name);
    try {
      const rank = m._lf_output_rank(namePtr);
      if (rank < 0) throw new Error(`Goals model did not produce output '${name}'`);
      const shape: number[] = [];
      let length = 1;
      for (let i = 0; i < rank; i++) {
        const d = m._lf_output_dim(namePtr, i);
        shape.push(d);
        length *= d;
      }
      const start = m._lf_output_ptr(namePtr) / 8;
      return { shape, data: m.HEAPF64.slice(start, start + length) };
    } finally {
      m._free(namePtr);
    }
  }
}
