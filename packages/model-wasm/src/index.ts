/** Emscripten build of leapfrog-core (Goals) plus a TS wrapper exposing `ModelRunner`. */
export const PACKAGE_NAME = '@lf-local/model-wasm';
export { GoalsModel, loadGoalsModule } from './goalsModel';
export type { GoalsWasmModule, GoalsModuleFactory } from './goalsModel';
export { WorkerModelRunner, createGoalsWorkerRunner } from './workerRunner';
export type { WorkerLike } from './workerRunner';
export type { WorkerRequest, WorkerResponse } from './worker';
