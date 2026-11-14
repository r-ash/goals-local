import type { ModelRunner, ModelYears, ParamValue, RawOutputs } from '@lf-local/domain';
import type { WorkerRequest, WorkerResponse } from './worker';

/** Minimal Worker surface so tests and callers can supply their own. */
export interface WorkerLike {
  postMessage(msg: WorkerRequest): void;
  addEventListener(type: 'message', cb: (ev: MessageEvent<WorkerResponse>) => void): void;
  addEventListener(type: 'error', cb: (ev: ErrorEvent) => void): void;
  terminate(): void;
}

/** `ModelRunner` that runs the WASM Goals model in a Web Worker. Runs are queued one at a time. */
export class WorkerModelRunner implements ModelRunner {
  private nextId = 1;
  private pending = new Map<
    number,
    { resolve: (o: RawOutputs) => void; reject: (e: Error) => void }
  >();
  /** Model-only duration (ms) of the most recent completed run, excluding marshalling. */
  lastRunMs: number | undefined;

  constructor(private readonly worker: WorkerLike) {
    worker.addEventListener('message', (ev) => {
      const res = ev.data;
      const p = this.pending.get(res.id);
      if (!p) return;
      this.pending.delete(res.id);
      if (res.ok) {
        this.lastRunMs = res.elapsedMs;
        p.resolve(res.outputs);
      } else {
        p.reject(new Error(res.error));
      }
    });
    worker.addEventListener('error', (ev) => {
      const err = new Error(`Model worker failed: ${ev.message}`);
      for (const p of this.pending.values()) p.reject(err);
      this.pending.clear();
    });
  }

  run(params: Record<string, ParamValue>, years: ModelYears): Promise<RawOutputs> {
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      this.pending.set(id, { resolve, reject });
      this.worker.postMessage({ id, params, years });
    });
  }

  dispose(): void {
    this.worker.terminate();
  }
}

/** Starts the model worker. The `new URL(...)` form is what Vite needs to bundle the worker. */
export function createGoalsWorkerRunner(): WorkerModelRunner {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  return new WorkerModelRunner(worker as unknown as WorkerLike);
}
