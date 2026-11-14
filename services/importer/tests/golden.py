"""A small, fully specified Baseline used for the cross-language format test."""

import json
from pathlib import Path

import numpy as np

from importer.baseline import Baseline

GOLDEN_DIR = Path(__file__).resolve().parents[3] / "packages" / "domain" / "test-data"
GOLDEN_BLOB = GOLDEN_DIR / "small.baseline.gz"
GOLDEN_EXPECTED = GOLDEN_DIR / "small.expected.json"


def small_baseline() -> Baseline:
    a3 = np.arange(24, dtype=np.float64).reshape((2, 3, 4), order="F") * 0.5 + 0.125
    return Baseline(
        metadata={
            "country": "XYZ",
            "projectionName": "Zanzibar café test",
            "firstYear": 1970,
            "finalYear": 1973,
            "goalsBaseYear": 1971,
            "sourceFilename": "small.PJNZ",
            "importedAt": "2026-01-01T00:00:00+00:00",
            "importerVersions": {"avenir-spectrum-import-pjnz": "0.1.16", "leapfrog-goals": None},
        },
        params={
            "scalar_int": 7,
            "scalar_float": 0.1,
            "mode": "calendar",
            "vec": np.array([1.5, -2.25, 3.0]),
            "mat_int": np.array([[1, 2, 3], [4, 5, 6]], dtype=np.int32, order="F"),
            "cube": np.asfortranarray(a3),
            "neg_zero_and_big": np.array([-0.0, 1e300, 5e-324]),
        },
    )


def expected_json(b: Baseline) -> dict:
    params = {}
    for k, v in b.params.items():
        if isinstance(v, str):
            params[k] = {"kind": "string", "value": v}
        elif isinstance(v, np.ndarray):
            params[k] = {
                "kind": "array",
                "dtype": "float64" if v.dtype.kind == "f" else "int32",
                "shape": list(v.shape),
                "data": v.ravel(order="F").tolist(),
            }
        else:
            params[k] = {
                "kind": "scalar",
                "dtype": "int32" if isinstance(v, int) else "float64",
                "value": v,
            }
    return {"metadata": b.metadata, "params": params}


def write_golden() -> None:
    from importer.baseline import encode_baseline

    b = small_baseline()
    GOLDEN_DIR.mkdir(parents=True, exist_ok=True)
    GOLDEN_BLOB.write_bytes(encode_baseline(b))
    GOLDEN_EXPECTED.write_text(json.dumps(expected_json(b), indent=1) + "\n")


if __name__ == "__main__":
    write_golden()
