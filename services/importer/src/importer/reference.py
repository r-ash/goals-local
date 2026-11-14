"""Native reference runs: Baseline params -> leapfrog_goals.run_goals -> raw outputs + Indicators.

Usage (from services/importer)::

    uv run python -m importer.reference            # every fixture present in fixtures/pjnz
    uv run python -m importer.reference Ghana.PJNZ # just some

Writes ``fixtures/reference/<Country>.json.gz`` and ``<Country>.baseline.gz`` (the Baseline
the reference was computed from). Only the South Africa files are committed.
"""

from __future__ import annotations

import base64
import gzip
import json
import sys
from pathlib import Path

import numpy as np

from importer.baseline import Baseline, encode_baseline
from importer.indicators import RAW_OUTPUTS, compute_indicators
from importer.pjnz import import_pjnz_file

REPO_ROOT = Path(__file__).resolve().parents[4]
FIXTURES_DIR = REPO_ROOT / "fixtures" / "pjnz"
REFERENCE_DIR = REPO_ROOT / "fixtures" / "reference"


def run_native(baseline_params: dict, first_year: int, final_year: int) -> dict[str, np.ndarray]:
    """Run the native Goals model and return only the Indicator-relevant raw outputs."""
    from leapfrog_goals import run_goals

    out = run_goals(baseline_params, output_years=range(first_year, final_year + 1))
    return {k: np.asarray(out[k]) for k in RAW_OUTPUTS}


def run_baseline(baseline: Baseline) -> dict[str, np.ndarray]:
    m = baseline.metadata
    return run_native(baseline.params, m["firstYear"], m["finalYear"])


def _pack(a: np.ndarray) -> dict:
    data = np.asarray(a, dtype="<f8").ravel(order="F").tobytes()
    return {
        "shape": list(a.shape),
        "dtype": "float64",
        "order": "F",
        "data": base64.b64encode(data).decode("ascii"),
    }


def reference_document(baseline: Baseline, raw: dict[str, np.ndarray]) -> dict:
    m = baseline.metadata
    return {
        "formatVersion": 1,
        "country": m["country"],
        "sourceFilename": m["sourceFilename"],
        "firstYear": m["firstYear"],
        "finalYear": m["finalYear"],
        "goalsBaseYear": m["goalsBaseYear"],
        "years": list(range(m["firstYear"], m["finalYear"] + 1)),
        "leapfrogGoalsVersion": m["importerVersions"].get("leapfrog-goals"),
        "raw": {k: _pack(v) for k, v in raw.items()},
        "indicators": compute_indicators(raw),
    }


def write_reference(pjnz: Path, out_dir: Path = REFERENCE_DIR) -> Path:
    baseline = import_pjnz_file(pjnz)
    raw = run_baseline(baseline)
    out_dir.mkdir(parents=True, exist_ok=True)
    stem = pjnz.stem
    target = out_dir / f"{stem}.json.gz"
    with gzip.GzipFile(target, "wb", mtime=0) as f:
        f.write(json.dumps(reference_document(baseline, raw), separators=(",", ":")).encode())
    (out_dir / f"{stem}.baseline.gz").write_bytes(encode_baseline(baseline))
    return target


def main(argv: list[str]) -> int:
    files = [FIXTURES_DIR / a for a in argv] if argv else sorted(FIXTURES_DIR.glob("*.PJNZ"))
    if not files:
        print(f"No PJNZ files in {FIXTURES_DIR}", file=sys.stderr)
        return 1
    for f in files:
        target = write_reference(f)
        print(f"{f.name} -> {target} ({target.stat().st_size / 1e6:.2f} MB)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
