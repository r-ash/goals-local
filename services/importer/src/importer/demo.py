"""Demo-fixture survey: which fixture shows a clear PrEP effect (and which use art_entry_option 0).

Usage (from services/importer)::

    uv run python -m importer.demo

For each fixture present, runs the native model for the Baseline and for a modified run where
female high-risk-heterosexual (HRH) PrEP coverage ramps linearly to 0.4 by 2030 (hold after) with
100% oral daily PrEP in that group's product mix, then compares new infections 2026-2035.
"""

from __future__ import annotations

import sys

import numpy as np

from importer.pjnz import import_pjnz_file
from importer.reference import FIXTURES_DIR, run_native

SEX_FEMALE = 1  # leapfrog sex index: 0 male, 1 female
RG_HRH = 3  # PrEP risk-group index: none, LRH, MRH, HRH, ...
PRODUCT_ORAL_DAILY = 0
PERIOD = (2026, 2035)


def with_female_hrh_prep(
    params: dict, first_year: int, base_year: int, target: float = 0.4, target_year: int = 2030
) -> dict:
    """Copy of Baseline params with female HRH PrEP coverage ramped to ``target``."""
    p = dict(params)
    cov = np.array(p["prep_cov"], order="F", copy=True)
    mix = np.array(p["prep_method_mix"], order="F", copy=True)
    base_idx = base_year - first_year
    start = cov[SEX_FEMALE, RG_HRH, base_idx]
    for t in range(base_idx + 1, cov.shape[-1]):
        year = first_year + t
        frac = min(1.0, (year - base_year) / (target_year - base_year))
        cov[SEX_FEMALE, RG_HRH, t] = start + (target - start) * frac
        mix[SEX_FEMALE, RG_HRH, :, t] = 0.0
        mix[SEX_FEMALE, RG_HRH, PRODUCT_ORAL_DAILY, t] = 1.0
    p["prep_cov"] = cov
    p["prep_method_mix"] = mix
    return p


def survey() -> list[dict]:
    rows = []
    for f in sorted(FIXTURES_DIR.glob("*.PJNZ")):
        b = import_pjnz_file(f)
        m = b.metadata
        a, z = PERIOD
        sl = slice(a - m["firstYear"], z - m["firstYear"] + 1)
        base = run_native(b.params, m["firstYear"], m["finalYear"])["p_infections"]
        mod_params = with_female_hrh_prep(b.params, m["firstYear"], m["goalsBaseYear"])
        mod = run_native(mod_params, m["firstYear"], m["finalYear"])["p_infections"]
        base_inf = float(base[..., sl].sum())
        mod_inf = float(mod[..., sl].sum())
        cov = b.params["prep_cov"][SEX_FEMALE, RG_HRH, m["goalsBaseYear"] - m["firstYear"] + 1]
        mix_sum = float(b.params["prep_method_mix"][SEX_FEMALE, RG_HRH, :, -1].sum())
        rows.append(
            {
                "fixture": f.name,
                "goalsBaseYear": m["goalsBaseYear"],
                "artEntryOption": int(b.params["art_entry_option"]),
                "baselineInfections": base_inf,
                "prepInfections": mod_inf,
                "averted": base_inf - mod_inf,
                "pctAverted": 100 * (base_inf - mod_inf) / base_inf if base_inf else float("nan"),
                "baselineFemaleHrhPrepCovAfterBase": float(cov),
                "baselineFemaleHrhMixSumFinalYear": mix_sum,
            }
        )
    return rows


def main() -> int:
    rows = survey()
    print(
        "| fixture | base yr | art_entry_option | infections 2026-35 baseline | with PrEP"
        " | averted | % |"
        " base F-HRH PrEP cov (base yr+1) | base F-HRH mix sum |"
    )
    print("|---|---|---|---|---|---|---|---|---|")
    for r in rows:
        print(
            f"| {r['fixture']} | {r['goalsBaseYear']} | {r['artEntryOption']} | "
            f"{r['baselineInfections']:,.0f} | {r['prepInfections']:,.0f} | {r['averted']:,.0f} | "
            f"{r['pctAverted']:.2f} | {r['baselineFemaleHrhPrepCovAfterBase']:.2f} | "
            f"{r['baselineFemaleHrhMixSumFinalYear']:.2f} |"
        )
    return 0


if __name__ == "__main__":
    sys.exit(main())
