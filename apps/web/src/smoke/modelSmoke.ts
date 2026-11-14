// Dev-only page (/model-smoke.html): runs the SouthAfrica Baseline through the WASM model in a
// Web Worker and shows a number. Used by e2e/model-wasm.spec.ts.
import { gzipSync } from 'fflate';
import { computeIndicators, decodeBaseline } from '@lf-local/domain';
import { createGoalsWorkerRunner } from '@lf-local/model-wasm';
import baselineUrl from '../../../../fixtures/reference/SouthAfrica.baseline.gz?url';

const set = (id: string, text: string) => {
  const el = document.getElementById(id);
  if (el) el.textContent = text;
};

async function main() {
  let bytes = new Uint8Array(await (await fetch(baselineUrl)).arrayBuffer());
  // The dev server may send .gz files with Content-Encoding: gzip, so the browser has already
  // decompressed them; decodeBaseline wants the gzipped form.
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) bytes = gzipSync(bytes);
  const baseline = decodeBaseline(bytes);
  const { firstYear, finalYear } = baseline.metadata;
  const runner = createGoalsWorkerRunner();
  // first run includes loading + instantiating the WASM module; time a second one too
  await runner.run(baseline.params, { firstYear, finalYear });
  const t0 = performance.now();
  const out = await runner.run(baseline.params, { firstYear, finalYear });
  set('roundtrip', (performance.now() - t0).toFixed(0));
  set('timing', (runner.lastRunMs ?? NaN).toFixed(0));
  const ind = computeIndicators(out);
  set('result', Math.round(ind.newInfections[2030 - firstYear] ?? NaN).toString());
  set('status', 'Done');
  runner.dispose();
}

main().catch((e) => set('status', `Error: ${(e as Error).message}`));
