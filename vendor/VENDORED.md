# Vendored code

## leapfrog-core

- Source: `~/projects/leapfrog/leapfrog` (github.com/hivtools/leapfrog), `leapfrog-core/` directory
- Commit: `e42e108c` (main, "Merge pull request #410 from hivtools/validator-13")
- Goals model sources (`include/models/goals_simulation.hpp`) are unchanged since `99d5396c`, the commit that released `leapfrog-goals==1.0.7` on PyPI — so a build from this snapshot should match that native wheel exactly. That wheel is our parity reference.
- `include/generated/*` was produced by running leapfrog's `codegen` (`uv run src/main.py`) against this commit. The upstream codegen crashes at the Delphi step after all C++ headers are written; that is expected and harmless here. **Do not re-run codegen from the upstream checkout** — its local generated headers are stale.
- `REFERENCE_goals_py_binding.cpp` and `REFERENCE_c_interface.cpp` are upstream binding files copied for reference only (how to call `leapfrog::Leapfrog<…, leapfrog::Goals>`); they are not built.
- License: MIT (`LICENSE.txt`).

### Local patches

None (issue 03: the WASM build compiles the vendored headers unmodified; `packages/model-wasm/cpp/shim/nanobind` is a stand-in for nanobind so the generated `py_interface` adapters compile under Emscripten). If you patch anything under `vendor/leapfrog-core/` (e.g. for Emscripten), list each change here with a one-line reason.

## fixtures/pjnz

- Copied from `~/projects/avenir/SpectrumEngine/tests/resources/pjnz/goals/`.
- Only `SouthAfrica.PJNZ` is committed (it is already public in the `leapfrog-goals` sdist on PyPI); the rest are gitignored.
- Known quirk: in `SouthAfrica.PJNZ`, female high-risk heterosexual PrEP coverage is 50% from 2025 but that group's product mix is all zeros, so PrEP has no effect there.
