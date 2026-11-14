import gzip
import json
import shutil
import subprocess

import numpy as np
import pytest

from importer.baseline import Baseline, decode_baseline, encode_baseline
from tests.golden import GOLDEN_BLOB, GOLDEN_EXPECTED, expected_json, small_baseline


def assert_equal(a: Baseline, b: Baseline) -> None:
    assert a.metadata == b.metadata
    assert list(a.params) == list(b.params)
    for k, va in a.params.items():
        vb = b.params[k]
        if isinstance(va, np.ndarray):
            assert isinstance(vb, np.ndarray)
            assert va.shape == vb.shape
            assert va.dtype == vb.dtype
            assert vb.flags["F_CONTIGUOUS"]
            np.testing.assert_array_equal(va, vb)
        else:
            assert type(va) is type(vb)
            assert va == vb


def test_round_trip_small():
    b = small_baseline()
    assert_equal(b, decode_baseline(encode_baseline(b)))


def test_encoding_is_deterministic():
    b = small_baseline()
    assert encode_baseline(b) == encode_baseline(b)


def test_arrays_are_stored_column_major():
    b = Baseline(metadata={}, params={"m": np.array([[1.0, 2.0, 3.0], [4.0, 5.0, 6.0]])})
    payload = gzip.decompress(encode_baseline(b))
    header_len = int.from_bytes(payload[8:12], "little")
    start = 12 + header_len + (-(12 + header_len)) % 8
    flat = np.frombuffer(payload, dtype="<f8", count=6, offset=start)
    assert flat.tolist() == [1.0, 4.0, 2.0, 5.0, 3.0, 6.0]


def test_rejects_garbage():
    with pytest.raises(ValueError):
        decode_baseline(b"not gzip")
    with pytest.raises(ValueError):
        decode_baseline(gzip.compress(b"XXXX" + bytes(20)))


def test_unsupported_dtype_and_overflow():
    with pytest.raises(ValueError):
        encode_baseline(Baseline({}, {"x": np.array(["a"])}))
    with pytest.raises(ValueError):
        encode_baseline(Baseline({}, {"x": np.array([2**40], dtype=np.int64)}))


def test_golden_file_matches_python_encoding():
    """The committed golden file (decoded by the TS tests) is what Python produces today."""
    assert GOLDEN_BLOB.exists(), "run `uv run python -m tests.golden` to create the golden file"
    # compare the uncompressed payload: gzip output may differ between zlib builds
    golden = gzip.decompress(GOLDEN_BLOB.read_bytes())
    assert golden == gzip.decompress(encode_baseline(small_baseline()))
    assert json.loads(GOLDEN_EXPECTED.read_text()) == json.loads(
        json.dumps(expected_json(small_baseline()))
    )
    assert_equal(small_baseline(), decode_baseline(GOLDEN_BLOB.read_bytes()))


@pytest.mark.skipif(shutil.which("node") is None, reason="node not installed")
def test_ts_encoded_baseline_decodes_in_python():
    """Cross-language, other direction: TS decode+encode of the golden file, decoded by Python."""
    script = GOLDEN_BLOB.parents[1] / "scripts" / "reencode.ts"
    out = subprocess.run(
        ["node", "--experimental-strip-types", "--no-warnings", str(script), str(GOLDEN_BLOB)],
        capture_output=True,
        check=True,
        cwd=GOLDEN_BLOB.parents[1],
    ).stdout
    assert_equal(small_baseline(), decode_baseline(out))
