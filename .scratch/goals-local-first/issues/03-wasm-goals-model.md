# 03 — Goals model in WebAssembly, with native parity

Status: ready-for-agent
Blocked by: 02

## What to build

The riskiest piece. `packages/model-wasm`:

- Emscripten build of `vendor/leapfrog-core` for `leapfrog::Goals`, run inside the official `emscripten/emsdk` Docker image (pin a tag that supports C++20; no local emsdk install). `pnpm build:wasm` produces an ES module + `.wasm`. Release optimisation (`-O3`), `ALLOW_MEMORY_GROWTH`, exceptions enabled if leapfrog throws (`-fexceptions` or `-sDISABLE_EXCEPTION_CATCHING=0`) so invalid input yields a JS error, not an abort.
- A thin C++ binding (embind or a C ABI) — your choice — that accepts the Baseline's parameters (name → typed array + shape, or the encoded Baseline bytes) and output years, calls `leapfrog::Leapfrog<…, leapfrog::Goals>::run_model`, and returns only the Indicator-relevant outputs (PRD "The model boundary"). Look at `REFERENCE_goals_py_binding.cpp`, `REFERENCE_c_interface.cpp`, and the generated `cpp_interface`/`c_interface` adapters for how params are mapped; reuse generated adapters where they fit.
- TS wrapper exposing `ModelRunner` (defined in `packages/domain`): `run(params, years) → Promise<RawOutputs>`, executed in a Web Worker (worker entry exported from the package).
- If you must patch vendored sources, keep patches minimal and list them in `vendor/VENDORED.md`.

## Acceptance criteria

- [ ] `pnpm build:wasm` works from a clean checkout with only Docker installed.
- [ ] Parity test (vitest, Node): for each present fixture, WASM raw outputs match `fixtures/reference/*.json.gz` to relative tolerance 1e-9 (absolute 1e-9 near zero). If not bit-exact, document observed max differences.
- [ ] Indicators computed in TS from WASM outputs match the Python reference Indicators.
- [ ] Timing for one full run recorded in `## Comments` (Node and, via a Playwright smoke page, browser worker).
- [ ] A Playwright test loads a page that runs SouthAfrica in a Web Worker and displays a number.
- [ ] If after genuine effort the build cannot be made to work: set `Status: ready-for-human`, write up exactly what failed — issue 04 (fallback) then runs.

## Comments
