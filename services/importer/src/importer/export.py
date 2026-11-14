"""Scenario Edits -> PJNZ.

SpectrumEngine's published exporter (`avenir-spectrum-export-pjnz`, `Tools.ExportPJNZ`) rebuilds a
PJNZ from modvars but only writes the `.PJN` and `.DP` files (plus DPUA/EPP extras): the Goals
module files (`.RN`, `.HV`, ...) are dropped, so a PJNZ made that way has lost PrEP and
the rest of the Goals inputs. So instead we *patch the original PJNZ*: every zip entry is copied
unchanged except the two CSV files that hold the three editable Interventions, in which only the
affected rows are rewritten:

- `.RN` `<PrEPCoverage MV>` (PrEP coverage, percent) and `<MethodMix MV5>` (product mix, percent)
- `.DP` `<HAARTBySex MV>` (adults on ART, number or percent) and `<HAARTBySexPerNum MV>` (flag)

This is the reverse of `modvars_to_leapfrog` for these inputs: modvars store percentages x100.
Only years after the Goals base year are written (earlier years equal the Baseline by definition).
The original PJNZ is needed because the Project does not store it (see issue 16 comments).
"""

from __future__ import annotations

import csv
import io
import zipfile
from dataclasses import dataclass, field

from importer.pjnz import ImportFailure, import_pjnz_bytes

SEXES = ("male", "female")
# leapfrog risk-group order (prep_cov has the first 9, prep_method_mix all 10)
RISK_GROUPS = ("none", "lrh", "mrh", "hrh", "idu", "msm", "msmlr", "msmmr", "msmhr", "msmidu")
N_PRODUCTS = 10
# Products stored in the .RN file per sex, as leapfrog product indices. Males have no ring row.
FILE_PRODUCTS = {"male": [0, 1, 2, 3, 4, 5, 7, 8, 9], "female": list(range(10))}
# Female risk groups present in the .RN mix block: LRH, MRH, HRH, IDU
FEMALE_MIX_GROUPS = 4
DATA_START_COL = 3  # GB_RW_DataStartCol
MIX_DATA_START_COL = DATA_START_COL + 3
DP_PERCENT = 1  # SpectrumCommon DP_Percent


class ExportFailure(Exception):
    """The Edits cannot be written into this PJNZ (-> HTTP 4xx)."""


@dataclass
class ExportResult:
    pjnz: bytes
    #: Input series that could not be represented in the PJNZ and were skipped.
    skipped: list[str] = field(default_factory=list)
    #: Input series that were written.
    written: list[str] = field(default_factory=list)


def _parse_key(key: str) -> tuple[str, str, str | None]:
    parts = key.split("|")
    intervention, sex = parts[0], parts[1] if len(parts) > 1 else ""
    rg = parts[2] if len(parts) > 2 else None
    if intervention not in ("prep_cov", "prep_mix", "art_cov") or sex not in SEXES:
        raise ExportFailure(f"Invalid Input series key: {key}")
    if intervention != "art_cov" and rg not in RISK_GROUPS:
        raise ExportFailure(f"Invalid Input series key: {key}")
    return intervention, sex, rg


def _fmt(value: float) -> str:
    """Percent cell text (value is a fraction in 0..1)."""
    text = f"{value * 100:.10g}"
    return "0" if text in ("-0", "") else text


def _read_rows(data: bytes) -> list[list[str]]:
    return list(csv.reader(io.StringIO(data.decode("utf-8"), newline="")))


def _write_rows(rows: list[list[str]]) -> bytes:
    out = io.StringIO(newline="")
    csv.writer(out, lineterminator="\r\n").writerows(rows)
    return out.getvalue().encode("utf-8")


def _tag_row(rows: list[list[str]], tag: str) -> int:
    for i, r in enumerate(rows):
        if r and r[0].strip().lstrip("﻿") == tag:
            return i
    raise ExportFailure(f"This PJNZ has no {tag} block.")


def _set_years(
    row: list[str], start_col: int, first_year: int, values: list[float], years: range, fmt
) -> None:
    need = start_col + (years.stop - 1 - first_year) + 1
    if len(row) < need:
        row.extend([""] * (need - len(row)))
    for y in years:
        row[start_col + (y - first_year)] = fmt(values[y - first_year])


def _check_row(rows: list[list[str]], idx: int, block: str) -> list[str]:
    if idx >= len(rows) or not rows[idx] or rows[idx][0].startswith("<"):
        raise ExportFailure(f"Unexpected layout of the {block} block in this PJNZ.")
    return rows[idx]


def _patch_rn(
    data: bytes,
    edits: dict[str, list[float]],
    first_year: int,
    years: range,
    skipped: list[str],
    written: list[str],
) -> bytes:
    rows = _read_rows(data)
    n_years = years.stop - first_year  # years run first_year..final_year; stop = final + 1
    for key, values in edits.items():
        intervention, sex, rg = _parse_key(key)
        if intervention == "art_cov":
            continue
        g = RISK_GROUPS.index(rg or "")
        if g == 0 or (sex == "female" and g >= 5):
            # 'not sexually active' and the female MSM groups have no rows in the file.
            skipped.append(key)
            continue
        if intervention == "prep_cov":
            tag = _tag_row(rows, "<PrEPCoverage MV>")
            # male LRH..MSMIDU (9 rows) then female LRH..MSMIDU (9 rows) after tag+3
            idx = tag + 3 + (0 if sex == "male" else 9) + (g - 1)
            row = _check_row(rows, idx, "PrEPCoverage")
            _set_years(row, DATA_START_COL, first_year, values, years, _fmt)
            written.append(key)
            continue
        # prep_mix: rows are labelled in columns 3 (risk group, RN index = leapfrog + 1) and 4 (sex)
        tag = _tag_row(rows, "<MethodMix MV5>")
        products = FILE_PRODUCTS[sex]
        sex_label = "1" if sex == "male" else "2"
        by_product: dict[int, int] = {}
        i = tag + 3
        ordinal = 0
        while i < len(rows) and rows[i] and not rows[i][0].startswith("<"):
            r = rows[i]
            if len(r) > 5 and r[3].strip() == str(g + 1) and r[4].strip() == sex_label:
                if ordinal < len(products):
                    by_product[products[ordinal]] = i
                ordinal += 1
            i += 1
        if ordinal != len(products):
            raise ExportFailure(
                f"Unexpected layout of the MethodMix block for {key} ({ordinal} rows found)."
            )
        for p in range(N_PRODUCTS):
            series = values[p * n_years : (p + 1) * n_years]
            if p not in by_product:
                if any(abs(v) > 1e-9 for v in series[years.start - first_year :]):
                    skipped.append(f"{key} (product {p}: not stored for males)")
                continue
            _set_years(rows[by_product[p]], MIX_DATA_START_COL, first_year, series, years, _fmt)
        written.append(key)
    return _write_rows(rows)


def _patch_dp(
    data: bytes, edits: dict[str, list[float]], first_year: int, years: range, written: list[str]
) -> bytes:
    rows = _read_rows(data)
    for key, values in edits.items():
        intervention, sex, _ = _parse_key(key)
        if intervention != "art_cov":
            continue
        offset = 1 if sex == "male" else 2  # file rows: Male+Female, Males, Females
        num = _check_row(rows, _tag_row(rows, "<HAARTBySex MV>") + 3 + offset, "HAARTBySex")
        flag_tag = _tag_row(rows, "<HAARTBySexPerNum MV>")
        flag = _check_row(rows, flag_tag + 3 + offset, "HAARTBySexPerNum")
        _set_years(num, DATA_START_COL, first_year, values, years, _fmt)  # coverage as percent
        _set_years(flag, DATA_START_COL, first_year, [DP_PERCENT] * len(values), years, str)
        written.append(key)
    return _write_rows(rows)


def export_pjnz(original: bytes, edits: dict[str, list[float]]) -> ExportResult:
    """Return a PJNZ equal to `original` but with the Edits' series written in.

    `edits` maps Input series keys (`prep_cov|female|hrh`, `prep_mix|male|lrh`, `art_cov|male`) to
    full-length series: one value per year first..final; PrEP product mix is product-major
    (`product * nYears + year`). Raises ImportFailure / ExportFailure for unusable input.
    """
    meta = import_pjnz_bytes(original, "original.PJNZ").metadata
    first, final, base = meta["firstYear"], meta["finalYear"], meta["goalsBaseYear"]
    n_years = final - first + 1
    for key, values in edits.items():
        intervention, _, _ = _parse_key(key)
        expected = n_years * (N_PRODUCTS if intervention == "prep_mix" else 1)
        if len(values) != expected:
            raise ExportFailure(
                f"Edit {key} has {len(values)} values but this PJNZ needs {expected} "
                f"({first}-{final}): is this the PJNZ the Project was created from?"
            )
    years = range(base + 1, final + 1)  # only years after the Goals base year are Edited
    result = ExportResult(pjnz=b"")
    out = io.BytesIO()
    with (
        zipfile.ZipFile(io.BytesIO(original)) as zin,
        zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zout,
    ):
        names = zin.namelist()
        touched = False
        for info in zin.infolist():
            data = zin.read(info.filename)
            lname = info.filename.lower()
            if lname.endswith(".rn") and any(not k.startswith("art_cov") for k in edits):
                data = _patch_rn(data, edits, first, years, result.skipped, result.written)
                touched = True
            elif lname.endswith(".dp") and any(k.startswith("art_cov") for k in edits):
                data = _patch_dp(data, edits, first, years, result.written)
                touched = True
            zout.writestr(info, data, compress_type=zipfile.ZIP_DEFLATED)
        if edits and not touched:
            raise ExportFailure(f"No .RN/.DP file to edit in this PJNZ ({names}).")
    result.pjnz = out.getvalue()
    return result


__all__ = ["ExportFailure", "ExportResult", "ImportFailure", "export_pjnz"]
