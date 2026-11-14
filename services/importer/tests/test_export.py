import io
import zipfile

import numpy as np
import pytest
from fastapi.testclient import TestClient

from importer.app import app
from importer.export import ExportFailure, export_pjnz
from importer.pjnz import import_pjnz_bytes
from tests.conftest import FIXTURES

client = TestClient(app)
SA = FIXTURES / "SouthAfrica.PJNZ"
N = 81  # 1970..2050
BASE = 2025
FUTURE = slice(BASE - 1970 + 1, N)  # years after the Goals base year


@pytest.fixture(scope="module")
def original() -> bytes:
    return SA.read_bytes()


@pytest.fixture(scope="module")
def baseline(original):
    return import_pjnz_bytes(original, "SouthAfrica.PJNZ")


def ramp(start: float, end: float) -> list[float]:
    """A series that is `start` up to the base year then ramps to `end` by 2050."""
    out = [start] * N
    for i, y in enumerate(range(BASE + 1, 2051), 1):
        out[y - 1970] = start + (end - start) * i / (2050 - BASE)
    return out


def test_no_edits_changes_nothing(original, baseline):
    res = export_pjnz(original, {})
    again = import_pjnz_bytes(res.pjnz, "x.PJNZ")
    for k, v in baseline.params.items():
        if isinstance(v, np.ndarray):
            np.testing.assert_array_equal(v, again.params[k])
    # untouched entries are byte-identical
    with zipfile.ZipFile(io.BytesIO(original)) as a, zipfile.ZipFile(io.BytesIO(res.pjnz)) as b:
        assert a.namelist() == b.namelist()
        for n in a.namelist():
            assert a.read(n) == b.read(n), n


def test_prep_coverage_and_art_round_trip(original, baseline):
    edits = {
        "prep_cov|female|hrh": ramp(0.5, 0.9),
        "prep_cov|male|msm": ramp(0.0, 0.3),
        "art_cov|male": ramp(0.7, 0.95),
        "art_cov|female": ramp(0.8, 0.95),
    }
    res = export_pjnz(original, edits)
    assert sorted(res.written) == sorted(edits)
    again = import_pjnz_bytes(res.pjnz, "x.PJNZ")

    expected = {k: v.copy() for k, v in baseline.params.items() if isinstance(v, np.ndarray)}
    expected["prep_cov"][1, 3, FUTURE] = edits["prep_cov|female|hrh"][FUTURE]
    expected["prep_cov"][0, 5, FUTURE] = edits["prep_cov|male|msm"][FUTURE]
    for s, key in ((0, "art_cov|male"), (1, "art_cov|female")):
        expected["art15plus_num"][s, FUTURE] = edits[key][FUTURE]
        expected["art15plus_isperc"][s, FUTURE] = 1
    for k, v in expected.items():
        np.testing.assert_allclose(again.params[k], v, rtol=0, atol=1e-9, err_msg=k)
    assert again.metadata["goalsBaseYear"] == baseline.metadata["goalsBaseYear"]
    # history is untouched
    np.testing.assert_array_equal(
        again.params["prep_cov"][:, :, : BASE - 1970 + 1],
        baseline.params["prep_cov"][:, :, : BASE - 1970 + 1],
    )


def mix_series(shares: dict[int, float]) -> list[float]:
    out = [0.0] * (10 * N)
    for p, s in shares.items():
        for y in range(N):
            out[p * N + y] = s
    return out


def test_prep_mix_round_trip_male_lrh(original, baseline):
    # Male LRH is the one mix block the importer reads at the right rows (see issue 16 notes).
    series = mix_series({0: 0.25, 4: 0.5, 5: 0.25})
    res = export_pjnz(original, {"prep_mix|male|lrh": series})
    again = import_pjnz_bytes(res.pjnz, "x.PJNZ")
    expected = baseline.params["prep_method_mix"].copy()
    for p in range(10):
        expected[0, 1, p, FUTURE] = series[p * N : (p + 1) * N][FUTURE.start : FUTURE.stop]
    np.testing.assert_allclose(again.params["prep_method_mix"], expected, atol=1e-9)


def test_prep_mix_written_to_labelled_rows(original):
    """Female HRH mix lands on the rows labelled for it in the .RN file."""
    series = mix_series({3: 0.4, 5: 0.6})
    res = export_pjnz(original, {"prep_mix|female|hrh": series})
    with zipfile.ZipFile(io.BytesIO(res.pjnz)) as z:
        rn = z.read([n for n in z.namelist() if n.lower().endswith(".rn")][0]).decode("utf-8-sig")
    import csv

    rows = list(csv.reader(io.StringIO(rn, newline="")))
    hrh_f = [r for r in rows if len(r) > 6 and r[3] == "4" and r[4] == "2"]
    assert len(hrh_f) == 10
    col = 6 + (2030 - 1970)
    assert [float(r[col]) for r in hrh_f] == [0, 0, 0, 40, 0, 60, 0, 0, 0, 0]
    col_hist = 6 + (2020 - 1970)  # history untouched
    assert [float(r[col_hist]) for r in hrh_f] != [0, 0, 0, 40, 0, 60, 0, 0, 0, 0]


def test_unrepresentable_series_are_skipped(original):
    mix_key = "prep_mix|male|lrh"
    res = export_pjnz(original, {"prep_cov|male|none": ramp(0, 0.1), mix_key: mix_series({6: 1.0})})
    assert "prep_cov|male|none" in res.skipped
    assert any(s.startswith(mix_key) for s in res.skipped)  # male ring has no row


def test_wrong_pjnz_is_rejected(original):
    with pytest.raises(ExportFailure, match="needs 81"):
        export_pjnz(original, {"art_cov|male": [0.5] * 10})
    with pytest.raises(ExportFailure, match="Invalid Input series key"):
        export_pjnz(original, {"nonsense|male": [0.5] * N})


def test_export_endpoint(original, baseline):
    import json

    edits = {"art_cov|male": ramp(0.7, 0.95)}
    r = client.post(
        "/export",
        files={"file": ("SouthAfrica.PJNZ", original, "application/zip")},
        data={"edits": json.dumps(edits)},
    )
    assert r.status_code == 200, r.text
    assert 'filename="SouthAfrica' in r.headers["content-disposition"]
    again = import_pjnz_bytes(r.content, "x.PJNZ")
    np.testing.assert_allclose(
        again.params["art15plus_num"][0, FUTURE], edits["art_cov|male"][FUTURE]
    )

    bad = client.post(
        "/export",
        files={"file": ("x.PJNZ", original, "application/zip")},
        data={"edits": json.dumps({"art_cov|male": [0.5]})},
    )
    assert bad.status_code == 422
    notjson = client.post(
        "/export", files={"file": ("x.PJNZ", original, "application/zip")}, data={"edits": "{"}
    )
    assert notjson.status_code == 400
    notzip = client.post(
        "/export", files={"file": ("x.PJNZ", b"abc", "application/zip")}, data={"edits": "{}"}
    )
    assert notzip.status_code == 422
