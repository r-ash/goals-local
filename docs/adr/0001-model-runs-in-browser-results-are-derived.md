# The model runs in the browser and Results are never synced

The Goals model (leapfrog, C++) is compiled to WebAssembly and run client-side in a Web Worker. Results are treated as a pure function of a Project's inputs: they are recomputed locally on demand and are never stored on the server or synced between users. Only inputs sync.

We chose this because offline use is the primary requirement (users in SSA with unreliable connectivity) and a native Goals run for 1970–2050 takes ~0.04s, so a WASM run is cheap enough to repeat at will. Syncing only inputs (~1 MB) instead of full outputs (~24 MB) also means two users can never disagree about Results for the same inputs.

## Considered Options

- **Server-side model run (Python/native)** — simpler build, but no model runs while offline.
- **WASM plus server fallback** — deferred; not needed for the proof of concept.

## Consequences

- The model must be deterministic across platforms for "same inputs ⇒ same Results" to hold. WASM vs native floating-point differences should be checked against the Python `leapfrog_goals` build.
- Any future need to share Results with someone who can't run the model (e.g. a report) is an export concern, not a sync concern.
