# @lf-local/model-wasm

The Goals model (`vendor/leapfrog-core`, `leapfrog::Goals`) compiled to WebAssembly.

- `pnpm build:wasm` runs `build.sh`, which compiles `cpp/lf_wasm.cpp` with `em++` inside the
  `emscripten/emsdk` Docker image (pinned 4.0.10; arm64 hosts use the `-arm64` tag) into `build/lf_goals.{mjs,wasm}`. Only Docker is needed.
- `cpp/shim/nanobind/` is a ~120-line stand-in for nanobind. It lets us reuse leapfrog's generated
  `py_interface` adapters (all ~160 parameter mappings and the output builders) unchanged.
- `cpp/lf_wasm.cpp` is a small C ABI (`lf_set_*`, `lf_run`, `lf_output_*`) mirroring upstream's Python binding.
- `src/goalsModel.ts` marshals a Baseline's params in and the Indicator-relevant outputs out; `src/worker.ts` +
  `src/workerRunner.ts` provide the `ModelRunner` (from `@lf-local/domain`) backed by a Web Worker.
- Tests: `src/parity.test.ts` compares with `fixtures/reference/*.json.gz` (native `leapfrog-goals`); it is skipped
  if the WASM has not been built.
