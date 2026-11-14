"""FastAPI app for the PJNZ importer service."""

import json
from typing import Annotated

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response

from importer.baseline import encode_baseline
from importer.pjnz import ImportFailure, import_pjnz_bytes
from importer.versions import TRACKED_PACKAGES, package_versions  # noqa: F401

MAX_UPLOAD_BYTES = 100 * 1024 * 1024

app = FastAPI(title="lf-local importer")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Baseline-Metadata", "Content-Disposition"],
)


@app.get("/health")
def health() -> dict[str, object]:
    return {"status": "ok", "packages": package_versions()}


@app.post("/import")
def import_pjnz(file: Annotated[UploadFile, File(description="A Goals PJNZ file")]) -> Response:
    """PJNZ upload -> gzipped Baseline bytes; metadata JSON in the X-Baseline-Metadata header."""
    data = file.file.read(MAX_UPLOAD_BYTES + 1)
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(413, "File is too large to be a PJNZ.")
    if not data:
        raise HTTPException(400, "The uploaded file is empty.")
    try:
        baseline = import_pjnz_bytes(data, file.filename or "upload.PJNZ")
        body = encode_baseline(baseline)
    except ImportFailure as e:
        raise HTTPException(422, str(e)) from e
    return Response(
        content=body,
        media_type="application/octet-stream",
        headers={
            "X-Baseline-Metadata": json.dumps(baseline.metadata, ensure_ascii=True),
            "Content-Disposition": 'attachment; filename="baseline.lfbl"',
        },
    )
