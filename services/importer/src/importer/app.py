"""FastAPI app for the PJNZ importer service."""

import json
from typing import Annotated

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response

from importer.baseline import encode_baseline
from importer.export import ExportFailure, export_pjnz
from importer.pjnz import ImportFailure, import_pjnz_bytes
from importer.versions import TRACKED_PACKAGES, package_versions  # noqa: F401

MAX_UPLOAD_BYTES = 100 * 1024 * 1024

app = FastAPI(title="lf-local importer")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Baseline-Metadata", "X-Export-Skipped", "Content-Disposition"],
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


@app.post("/export")
def export(
    file: Annotated[UploadFile, File(description="The PJNZ the Project was created from")],
    edits: Annotated[str, Form(description="JSON {inputSeriesKey: number[]} for one Scenario")],
) -> Response:
    """Original PJNZ + a Scenario's Edits -> an edited PJNZ (unwritable series in a header)."""
    data = file.file.read(MAX_UPLOAD_BYTES + 1)
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(413, "File is too large to be a PJNZ.")
    try:
        parsed = json.loads(edits)
        if not isinstance(parsed, dict) or not all(
            isinstance(v, list) and all(isinstance(x, (int, float)) for x in v)
            for v in parsed.values()
        ):
            raise ValueError("edits must map Input series keys to arrays of numbers")
    except ValueError as e:
        raise HTTPException(400, f"Invalid edits: {e}") from e
    try:
        result = export_pjnz(data, parsed)
    except (ImportFailure, ExportFailure) as e:
        raise HTTPException(422, str(e)) from e
    stem = (file.filename or "projection").rsplit(".", 1)[0]
    return Response(
        content=result.pjnz,
        media_type="application/zip",
        headers={
            "Content-Disposition": f'attachment; filename="{stem}-scenario.PJNZ"',
            "X-Export-Skipped": json.dumps(result.skipped, ensure_ascii=True),
        },
    )
