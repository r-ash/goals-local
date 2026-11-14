import { createContext, useContext, type ReactNode } from 'react';
import type { ModelRunner } from '@lf-local/domain';
import { createGoalsWorkerRunner } from '@lf-local/model-wasm';

let worker: ModelRunner | undefined;

/** The default ModelRunner: the WASM Goals model in a Web Worker, started on first use. */
export const defaultRunner: ModelRunner = {
  run: (params, years) => (worker ??= createGoalsWorkerRunner()).run(params, years),
};

const RunnerContext = createContext<ModelRunner>(defaultRunner);

export function RunnerProvider({ runner, children }: { runner: ModelRunner; children: ReactNode }) {
  return <RunnerContext.Provider value={runner}>{children}</RunnerContext.Provider>;
}

export function useRunner(): ModelRunner {
  return useContext(RunnerContext);
}
