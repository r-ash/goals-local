# The backend is a Node sync relay plus a Python PJNZ importer

The server side is two small services: a Node `automerge-repo` sync server that relays and stores Project documents, and a Python (FastAPI) importer that turns an uploaded PJNZ into a Baseline using Avenir's published SpectrumEngine packages (`avenir-spectrum-import-pjnz`, `avenir-spectrum-common`). Neither service runs the model (see ADR-0001).

Importing on the server means **creating a Project requires a connection**; everything afterwards (viewing, editing, running, comparing, sharing by Project file) works offline. We accepted this because the PJNZ → Goals-inputs mapping is ~2,000 lines of SpectrumEngine Python we don't want to port or fork, and the importer sits behind a narrow "PJNZ bytes → Baseline" boundary so it can later move into the browser via Pyodide (those packages are pure-Python wheels).

We use two languages because `automerge-repo`'s sync protocol is maintained in JavaScript, while the PJNZ import only exists in Python.

## Considered Options

- **In-browser import via Pyodide now** — fully offline Project creation, but a ~20–30 MB first download and dependency risk; kept as a stretch goal.
- **Port the import to TypeScript** — rejected; large, and would drift from SpectrumEngine.
- **One Python service doing both** — rejected; Python Automerge bindings lack a mature `automerge-repo` protocol implementation.
