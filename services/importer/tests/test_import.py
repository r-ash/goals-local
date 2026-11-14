import json
import zipfile

import numpy as np
import pytest
from fastapi.testclient import TestClient

from importer.app import app
from importer.baseline import decode_baseline, encode_baseline
from importer.pjnz import ImportFailure, import_pjnz_bytes, import_pjnz_file
from tests.conftest import FIXTURES, fixture_params

client = TestClient(app)


@pytest.mark.parametrize("pjnz", fixture_params())
def test_fixture_imports_and_round_trips(pjnz):
    b = import_pjnz_file(pjnz)
    m = b.metadata
    assert m["firstYear"] == 1970
    assert m["finalYear"] == 2050
    assert m["firstYear"] < m["goalsBaseYear"] < m["finalYear"]
    # calendar year, consistent with the leapfrog index
    assert m["goalsBaseYear"] == m["firstYear"] + b.params["goals_base_year_idx"]
    assert m["sourceFilename"] == pjnz.name
    assert m["country"]
    assert len(b.params) > 150
    assert b.params["prep_cov"].shape == (2, 9, 81)
    assert b.params["prep_method_mix"].shape == (2, 10, 10, 81)
    assert b.params["art15plus_num"].shape == (2, 81)

    decoded = decode_baseline(encode_baseline(b))
    assert decoded.metadata == m
    assert list(decoded.params) == list(b.params)
    for k, v in b.params.items():
        w = decoded.params[k]
        if isinstance(v, np.ndarray):
            np.testing.assert_array_equal(v, w)
        else:
            assert v == w


def test_baseline_params_run_in_native_model(south_africa_baseline):
    """A Baseline that went through encode/decode still runs, and gives identical results."""
    from importer.reference import run_baseline

    decoded = decode_baseline(encode_baseline(south_africa_baseline))
    a = run_baseline(south_africa_baseline)
    b = run_baseline(decoded)
    for k in a:
        np.testing.assert_array_equal(a[k], b[k])
    assert a["p_infections"].sum() > 0


@pytest.mark.skipif(not (FIXTURES / "SouthAfrica.PJNZ").exists(), reason="no fixture")
def test_import_endpoint_returns_baseline_and_metadata():
    data = (FIXTURES / "SouthAfrica.PJNZ").read_bytes()
    r = client.post("/import", files={"file": ("SouthAfrica.PJNZ", data)})
    assert r.status_code == 200
    assert r.headers["content-type"] == "application/octet-stream"
    meta = json.loads(r.headers["x-baseline-metadata"])
    assert meta["country"] == "ZAF"
    assert meta["goalsBaseYear"] == 2025
    b = decode_baseline(r.content)
    assert b.metadata == meta


def test_import_endpoint_rejects_non_pjnz():
    r = client.post("/import", files={"file": ("notes.txt", b"hello, I am not a PJNZ")})
    assert 400 <= r.status_code < 500
    assert "PJNZ" in r.json()["detail"]


def test_import_endpoint_rejects_empty_file():
    r = client.post("/import", files={"file": ("empty.PJNZ", b"")})
    assert r.status_code == 400


def test_import_endpoint_rejects_zip_that_is_not_a_projection(tmp_path):
    p = tmp_path / "x.zip"
    with zipfile.ZipFile(p, "w") as z:
        z.writestr("hello.txt", "hi")
    r = client.post("/import", files={"file": ("x.PJNZ", p.read_bytes())})
    assert 400 <= r.status_code < 500
    assert r.json()["detail"]


def test_import_endpoint_requires_a_file():
    assert client.post("/import").status_code == 422
    # a GET is not an import
    assert client.get("/import").status_code == 405


def test_import_pjnz_bytes_raises_import_failure():
    with pytest.raises(ImportFailure):
        import_pjnz_bytes(b"nope", "nope.PJNZ")
