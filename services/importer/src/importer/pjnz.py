"""PJNZ bytes/path -> Baseline, via Avenir's SpectrumEngine packages."""

from __future__ import annotations

import contextlib
import io
import os
import tempfile
import threading
import zipfile
from datetime import UTC, datetime
from pathlib import Path

import numpy as np

from importer.baseline import Baseline

# The SpectrumEngine importer keeps module-level state; serialise imports.
_LOCK = threading.Lock()


class ImportFailure(Exception):
    """The upload could not be turned into a Goals Baseline (-> HTTP 4xx)."""


def _quiet_import():
    # SpectrumCommon prints "Default data storage connection is not configured." on import.
    with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
        try:
            from leapfrog_goals import get_goals_ss
        except ImportError:  # in-browser (Pyodide) import: no native wheel
            from importer.goals_ss import get_goals_ss
        from SpectrumCommon.Const.PJ.PJNTags import (
            PJN_FinalYearTag,
            PJN_FirstYearTag,
            PJN_TitleTag,
        )
        from SpectrumCommon.Util.ConvertNumpy import modvars_to_numpy
        from SpectrumCommon.Util.LeapfrogDataMapping import modvars_to_leapfrog
        from Tools.ImportPJNZ.Importer import GB_ImportProjectionFromFile
    return (
        get_goals_ss,
        PJN_FirstYearTag,
        PJN_FinalYearTag,
        PJN_TitleTag,
        modvars_to_numpy,
        modvars_to_leapfrog,
        GB_ImportProjectionFromFile,
    )


def _versions() -> dict[str, str | None]:
    from importer.versions import package_versions

    return package_versions()


def import_pjnz_file(path: Path, source_filename: str | None = None) -> Baseline:
    """Import a PJNZ on disk. Raises ImportFailure for files that are not Goals PJNZs."""
    path = Path(path)
    if not zipfile.is_zipfile(path):
        raise ImportFailure("This is not a PJNZ file (a PJNZ is a zip archive).")
    (
        get_goals_ss,
        first_tag,
        final_tag,
        title_tag,
        modvars_to_numpy,
        modvars_to_leapfrog,
        import_projection,
    ) = _quiet_import()
    with _LOCK:
        try:
            with contextlib.redirect_stdout(io.StringIO()):
                raw, param, _epp, _shiny = import_projection(str(path))
        except Exception as e:  # SpectrumEngine raises assorted exception types
            raise ImportFailure(f"Could not read this PJNZ file: {e}") from e
        try:
            modvars = modvars_to_numpy(raw)
            with contextlib.redirect_stdout(io.StringIO()):
                params = modvars_to_leapfrog(modvars, get_goals_ss(), "Goals")
        except Exception as e:
            raise ImportFailure(
                "This PJNZ file does not contain the data needed for the Goals model "
                f"(is it a Goals projection?): {type(e).__name__}: {e}"
            ) from e
    if "goals_base_year_idx" not in params or "prep_cov" not in params:
        raise ImportFailure("This PJNZ file is not a Goals projection.")
    first_year = int(modvars[first_tag])
    final_year = int(modvars[final_tag])
    base_idx = int(params["goals_base_year_idx"])
    title = raw.get(title_tag)
    metadata = {
        "country": str(param.country),
        "projectionName": str(title) if title else Path(source_filename or path.name).stem,
        "firstYear": first_year,
        "finalYear": final_year,
        "goalsBaseYear": first_year + base_idx,
        "sourceFilename": source_filename or path.name,
        "importedAt": datetime.now(UTC).isoformat(timespec="seconds"),
        "importerVersions": _versions(),
    }
    clean: dict[str, object] = {}
    for k, v in params.items():
        if isinstance(v, np.ndarray):
            clean[k] = v
        elif isinstance(v, (np.floating, float)):
            clean[k] = float(v)
        elif isinstance(v, (np.integer, int)):
            clean[k] = int(v)
        else:
            clean[k] = v
    return Baseline(metadata=metadata, params=clean)  # type: ignore[arg-type]


def import_pjnz_bytes(data: bytes, source_filename: str) -> Baseline:
    fd, tmp = tempfile.mkstemp(suffix=".PJNZ")
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(data)
        return import_pjnz_file(Path(tmp), source_filename)
    finally:
        os.unlink(tmp)
