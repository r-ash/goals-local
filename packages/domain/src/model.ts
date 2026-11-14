import type { ParamValue } from './baseline';

/** Raw Goals outputs the Indicators need (PRD "The model boundary"). */
export const RAW_OUTPUT_NAMES = [
  'p_totpop',
  'p_hivpop',
  'p_infections',
  'p_hiv_deaths',
  'h_artpop',
  'hc1_artpop',
  'hc2_artpop',
] as const;
export type RawOutputName = (typeof RAW_OUTPUT_NAMES)[number];

/** One output array: column-major (Fortran order), year is the last dimension. */
export interface RawArray {
  shape: number[];
  data: Float64Array;
}
export type RawOutputs = Record<RawOutputName, RawArray>;

export interface ModelYears {
  /** First output year (the projection start year, e.g. 1970). */
  firstYear: number;
  /** Last output year, inclusive. */
  finalYear: number;
}

/**
 * The only way the web app runs the Goals model. The default implementation is WASM in a Web
 * Worker (`@lf-local/model-wasm`). Equivalent to Python
 * `leapfrog_goals.run_goals(params, output_years=range(firstYear, finalYear + 1))`.
 * Rejects with an Error for invalid input.
 */
export interface ModelRunner {
  run(params: Record<string, ParamValue>, years: ModelYears): Promise<RawOutputs>;
}
