/**
 * Web Worker entry: owns one WASM instance and answers `run` requests.
 * Import with `new Worker(new URL('@lf-local/model-wasm/worker', import.meta.url), { type: 'module' })`
 * (or via `createGoalsWorker()`).
 */
import type { ModelYears, ParamValue, RawOutputs } from '@lf-local/domain';
import { GoalsModel } from './goalsModel';

export interface WorkerRequest {
  id: number;
  params: Record<string, ParamValue>;
  years: ModelYears;
}
export type WorkerResponse =
  | { id: number; ok: true; outputs: RawOutputs; elapsedMs: number }
  | { id: number; ok: false; error: string };

interface WorkerScope {
  onmessage: ((ev: MessageEvent<WorkerRequest>) => void) | null;
  postMessage(msg: WorkerResponse, transfer?: Transferable[]): void;
}
const ctx = self as unknown as WorkerScope;

let model: Promise<GoalsModel> | undefined;

ctx.onmessage = async (ev: MessageEvent<WorkerRequest>) => {
  const { id, params, years } = ev.data;
  try {
    model ??= GoalsModel.create();
    const m = await model;
    const t0 = performance.now();
    const outputs = m.run(params, years);
    const elapsedMs = performance.now() - t0;
    const transfer = Object.values(outputs).map((a) => a.data.buffer);
    const res: WorkerResponse = { id, ok: true, outputs, elapsedMs };
    ctx.postMessage(res, transfer);
  } catch (e) {
    model = undefined; // allow retry after a load failure
    const res: WorkerResponse = { id, ok: false, error: (e as Error).message };
    ctx.postMessage(res);
  }
};
