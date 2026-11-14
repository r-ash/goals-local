"""Baseline binary format (mirrored in ``packages/domain/src/baseline.ts``).

Layout of the *uncompressed* payload (all integers little-endian)::

    bytes 0..3    magic  b"LFBL"
    bytes 4..7    uint32 format version (currently 1)
    bytes 8..11   uint32 H = byte length of the JSON header
    bytes 12..    H bytes of UTF-8 JSON header, then zero padding so that the data
                  section starts at a multiple of 8 bytes from the start of the payload
    data section  concatenated buffers; each parameter's buffer starts at ``offset``
                  (relative to the data section) and is ``length`` bytes long

The whole payload is gzipped (mtime 0, so encoding is deterministic).

JSON header::

    {"metadata": {...},
     "params": [{"name": str, "kind": "scalar"|"array"|"string",
                 "dtype": "float64"|"int32",    # scalar/array only
                 "shape": [int, ...],           # array only
                 "offset": int, "length": int,  # scalar/array only
                 "value": str}]}                # string only

Scalars are stored as one-element buffers (so NaN/Inf survive). Arrays are stored in
column-major (Fortran) order, as little-endian Float64 / Int32.
"""

from __future__ import annotations

import gzip
import json
import struct
from dataclasses import dataclass, field
from typing import Any

import numpy as np

MAGIC = b"LFBL"
FORMAT_VERSION = 1

ParamValue = np.ndarray | int | float | str

_DTYPES = {"float64": np.dtype("<f8"), "int32": np.dtype("<i4")}


@dataclass
class Baseline:
    metadata: dict[str, Any]
    params: dict[str, ParamValue] = field(default_factory=dict)


def _pad8(n: int) -> int:
    return (-n) % 8


def encode_baseline(baseline: Baseline) -> bytes:
    entries: list[dict[str, Any]] = []
    chunks: list[bytes] = []
    offset = 0
    for name, value in baseline.params.items():
        if isinstance(value, str):
            entries.append({"name": name, "kind": "string", "value": value})
            continue
        if isinstance(value, np.ndarray) and value.ndim > 0:
            kind = "array"
            arr = value
            shape: list[int] | None = list(value.shape)
        else:
            kind = "scalar"
            arr = np.asarray(value)
            shape = None
        if arr.dtype.kind == "f":
            dtype = "float64"
        elif arr.dtype.kind in "iu" or arr.dtype == np.bool_:
            dtype = "int32"
            if arr.size and (arr.min() < -(2**31) or arr.max() > 2**31 - 1):
                raise ValueError(f"parameter {name!r} does not fit in int32")
        else:
            raise ValueError(f"parameter {name!r} has unsupported dtype {arr.dtype}")
        data = np.asarray(arr, dtype=_DTYPES[dtype]).ravel(order="F").tobytes()
        entry: dict[str, Any] = {
            "name": name,
            "kind": kind,
            "dtype": dtype,
            "offset": offset,
            "length": len(data),
        }
        if shape is not None:
            entry["shape"] = shape
        entries.append(entry)
        chunks.append(data)
        offset += len(data)
        pad = _pad8(len(data))
        if pad:
            chunks.append(b"\x00" * pad)
            offset += pad
    header = json.dumps(
        {"metadata": baseline.metadata, "params": entries}, separators=(",", ":"), ensure_ascii=True
    ).encode("ascii")
    prefix_len = 12 + len(header)
    payload = b"".join(
        [
            MAGIC,
            struct.pack("<II", FORMAT_VERSION, len(header)),
            header,
            b"\x00" * _pad8(prefix_len),
            *chunks,
        ]
    )
    return gzip.compress(payload, compresslevel=6, mtime=0)


def decode_baseline(blob: bytes) -> Baseline:
    try:
        payload = gzip.decompress(blob)
    except (OSError, EOFError) as e:
        raise ValueError(f"not a gzipped Baseline: {e}") from e
    if payload[:4] != MAGIC:
        raise ValueError("bad Baseline magic")
    version, header_len = struct.unpack_from("<II", payload, 4)
    if version != FORMAT_VERSION:
        raise ValueError(f"unsupported Baseline format version {version}")
    header = json.loads(payload[12 : 12 + header_len].decode("ascii"))
    data_start = 12 + header_len + _pad8(12 + header_len)
    params: dict[str, ParamValue] = {}
    for e in header["params"]:
        if e["kind"] == "string":
            params[e["name"]] = e["value"]
            continue
        dt = _DTYPES[e["dtype"]]
        start = data_start + e["offset"]
        arr = np.frombuffer(payload, dtype=dt, count=e["length"] // dt.itemsize, offset=start)
        if e["kind"] == "scalar":
            params[e["name"]] = int(arr[0]) if e["dtype"] == "int32" else float(arr[0])
        else:
            params[e["name"]] = arr.reshape(e["shape"], order="F").astype(
                np.float64 if e["dtype"] == "float64" else np.int32, order="F"
            )
    return Baseline(metadata=header["metadata"], params=params)
