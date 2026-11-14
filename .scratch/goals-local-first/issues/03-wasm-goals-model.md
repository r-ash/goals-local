# 03 — Goals model in WebAssembly, with native parity

Status: done
Blocked by: 02

## What to build

The riskiest piece. `packages/model-wasm`:

- Emscripten build of `vendor/leapfrog-core` for `leapfrog::Goals`, run inside the official `emscripten/emsdk` Docker image (pin a tag that supports C++20; no local emsdk install). `pnpm build:wasm` produces an ES module + `.wasm`. Release optimisation (`-O3`), `ALLOW_MEMORY_GROWTH`, exceptions enabled if leapfrog throws (`-fexceptions` or `-sDISABLE_EXCEPTION_CATCHING=0`) so invalid input yields a JS error, not an abort.
- A thin C++ binding (embind or a C ABI) — your choice — that accepts the Baseline's parameters (name → typed array + shape, or the encoded Baseline bytes) and output years, calls `leapfrog::Leapfrog<…, leapfrog::Goals>::run_model`, and returns only the Indicator-relevant outputs (PRD "The model boundary"). Look at `REFERENCE_goals_py_binding.cpp`, `REFERENCE_c_interface.cpp`, and the generated `cpp_interface`/`c_interface` adapters for how params are mapped; reuse generated adapters where they fit.
- TS wrapper exposing `ModelRunner` (defined in `packages/domain`): `run(params, years) → Promise<RawOutputs>`, executed in a Web Worker (worker entry exported from the package).
- If you must patch vendored sources, keep patches minimal and list them in `vendor/VENDORED.md`.

## Acceptance criteria

- [x] `pnpm build:wasm` works from a clean checkout with only Docker installed.
- [x] Parity test (vitest, Node): for each present fixture, WASM raw outputs match `fixtures/reference/*.json.gz` to relative tolerance 1e-9 (absolute 1e-9 near zero). If not bit-exact, document observed max differences.
- [x] Indicators computed in TS from WASM outputs match the Python reference Indicators.
- [x] Timing for one full run recorded in `## Comments` (Node and, via a Playwright smoke page, browser worker).
- [x] A Playwright test loads a page that runs SouthAfrica in a Web Worker and displays a number.
- [x] If after genuine effort the build cannot be made to work: set `Status: ready-for-human`, write up exactly what failed — issue 04 (fallback) then runs.

## Comments

### Agent notes (issue 03)

**Result: WASM works; issue 04 (server fallback) is not needed.**

**Built**
- `packages/model-wasm/build.sh` (`pnpm build:wasm`): `em++ -std=c++20 -O3 -fexceptions`, emsdk **4.0.10** in Docker, ES module (`build/lf_goals.mjs` + 790 KB `.wasm`), memory growth, 8 MB stack, `FILESYSTEM=0`. Takes ~40 s. `build/` is gitignored.
- **Key decision: nanobind shim instead of hand-written adapters.** leapfrog's generated `py_interface/py_adapters.hpp` only needs a small slice of nanobind (`dict`, `cast`, `ndarray` data/size, and building `ndarray` outputs). `cpp/shim/nanobind/nanobind.h` provides exactly that, so all ~160 parameter mappings and output builders are reused unchanged and no vendored file is patched (VENDORED.md updated). `cpp/lf_wasm.cpp` is a plain C ABI (`lf_set_f64/i32/scalar/string`, `lf_run`, `lf_output_*`); it mirrors `leapfrog_py.hpp` (`get_opts` + `get_pars` + `run_model` + `build_output`). The shim converts int32<->float64 arrays on demand like nanobind does (needed for some fixtures).
- Exceptions are caught in C++ (`-fexceptions`) and surface as `Error("Goals model failed: ...")` with the C++ message; also validates output years before the model (native Python segfaults on bad years). Tested: bad years, missing param, truncated array; instance stays usable afterwards.
- `packages/domain`: `ModelRunner`, `RawOutputs`, `RAW_OUTPUT_NAMES` (`model.ts`) and the TS Indicator formulas `computeIndicators` (`indicators.ts`), tested against the Python reference Indicators in `fixtures/reference/*.json.gz` for every present fixture (tolerance 1e-9 rel + 1e-9 abs).
- `packages/model-wasm/src`: `GoalsModel` (sync, one WASM instance), `worker.ts` (worker entry; transfers output buffers), `WorkerModelRunner`/`createGoalsWorkerRunner()` (a `ModelRunner`; exposes `lastRunMs`).
- Dev-only page `apps/web/model-smoke.html` (`/model-smoke.html`) + `e2e/model-wasm.spec.ts` runs SouthAfrica in a worker and shows 2030 new infections. The spec skips if the WASM is not built.

**Parity** (vitest, all 8 fixtures present locally; only SouthAfrica reference is committed): all raw outputs within rel 1e-9 / abs 1e-9 of native. Not bit-exact: max relative difference 1.8e-11 (Azerbaijan), max absolute difference 1.4e-9 (DRC, large values, relative 2.4e-11). SouthAfrica: max abs 7.0e-10, max rel 2.9e-13. Likely FMA/compiler-level float differences between arm64 native and wasm. TS Indicators from WASM output match Python Indicators within the same tolerance.

**Timing** (Apple Silicon, one full 1970-2050 run): Node ~21-24 ms for the model alone (first run per fixture ~45 ms incl. warm-up; native reference is ~40 ms per ADR-0001, so WASM is no slower); browser worker (Chromium via Playwright) 22 ms model-only, 24 ms round trip incl. param marshalling, after the module was loaded by a first run.

**Things a human should know**
- **Docker pulls hung on this machine**: `docker pull emscripten/emsdk:*` and even `hello-world` hung indefinitely (daemon-side, though host curl to the registry worked). I downloaded the image layers by hand from Docker Hub with a script and ran `docker load`, tagging `emscripten/emsdk:4.0.10` and `:4.0.10-arm64`. On a normal machine `build.sh` will pull by itself.
- `DOCKER_DEFAULT_PLATFORM=linux/amd64` is set in the user's environment, which makes `docker run` ignore a local arm64 image. `build.sh` passes `--platform` explicitly (arm64 on Apple Silicon/aarch64, amd64 elsewhere). emsdk publishes the arm64 build under the `-arm64` tag suffix. The arm64 and x86 builds both emit the same wasm semantics.
- Vite dev serves `.gz` files with `Content-Encoding: gzip`, so the browser fetch returns decompressed bytes; the smoke page re-gzips them before `decodeBaseline`. Issue 05+ that fetches Baseline blobs over HTTP should be aware (storing the Baseline in Automerge is unaffected).
- The web app is not yet wired to the runner (that is a later issue); only the smoke page uses `createGoalsWorkerRunner()`. `pnpm test` runs the parity tests only if `pnpm build:wasm` has been run.
