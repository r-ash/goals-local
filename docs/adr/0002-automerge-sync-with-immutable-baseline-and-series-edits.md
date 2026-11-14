# Sync with Automerge; the Baseline is immutable and Edits replace whole series

Projects sync through Automerge (`automerge-repo`): browsers store documents in IndexedDB and exchange changes with a small relay/storage server over WebSocket when connected. The Baseline imported from a PJNZ is written once and never edited, so it needs no merging. Only a Project's metadata, Scenarios and Edits are mergeable state.

An Edit replaces one entire input time series (one input × sex × risk group or product, all years) as a single atomic value. Concurrent Edits to different series merge silently. Concurrent Edits to the same series resolve to Automerge's deterministic winner, and the app shows the conflict and lets the user adopt the losing version.

We chose whole-series Edits because per-year merging can combine two users' changes into a scale-up trajectory neither of them authored. Coherent curves matter more than the finest merge granularity.

## Considered Options

- **Yjs** — comparable CRDT, but its API is oriented to collaborative text.
- **Postgres-backed sync engines (ElectricSQL, PowerSync, Zero)** — more infrastructure, and suited to shared relational data, not a few small documents per Project.
- **Hand-rolled op log with per-cell LWW** — transparent, but re-implements storage, sync and conflict retrieval that Automerge provides.
- **Per-year (cell) Edits** — rejected; see above.
