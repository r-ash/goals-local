"""Reference Indicator formulas (PRD "Indicators"); the TS versions in packages/domain must agree.

Raw outputs are numpy arrays indexed [age (0..80), sex, year] (``p_*``) or with year last
(``h_artpop``, ``hc1_artpop``, ``hc2_artpop``).
"""

from __future__ import annotations

import numpy as np

RAW_OUTPUTS = (
    "p_totpop",
    "p_hivpop",
    "p_infections",
    "p_hiv_deaths",
    "h_artpop",
    "hc1_artpop",
    "hc2_artpop",
)
AGE_15, AGE_49 = 15, 49  # inclusive single ages


def compute_indicators(raw: dict[str, np.ndarray]) -> dict[str, list[float | None]]:
    """Annual Indicators, one value per output year. Undefined values are None."""
    sl = slice(AGE_15, AGE_49 + 1)
    infections = raw["p_infections"]
    totpop_1549 = raw["p_totpop"][sl].sum(axis=(0, 1))
    hivpop_1549 = raw["p_hivpop"][sl].sum(axis=(0, 1))
    inf_1549 = infections[sl].sum(axis=(0, 1))

    n_years = infections.shape[-1]
    incidence: list[float | None] = [None] * n_years
    for t in range(1, n_years):
        denom = totpop_1549[t - 1] - hivpop_1549[t - 1]
        incidence[t] = float(inf_1549[t] / denom * 1000) if denom > 0 else None

    prevalence = [
        float(h / p * 100) if p > 0 else None for h, p in zip(hivpop_1549, totpop_1549, strict=True)
    ]
    on_art = (
        raw["h_artpop"].sum(axis=(0, 1, 2, 3))
        + raw["hc1_artpop"].sum(axis=(0, 1, 2, 3))
        + raw["hc2_artpop"].sum(axis=(0, 1, 2, 3))
    )
    return {
        "newInfections": [float(x) for x in infections.sum(axis=(0, 1))],
        "incidence15to49": incidence,
        "prevalence15to49": prevalence,
        "numberOnArt": [float(x) for x in on_art],
        "aidsDeaths": [float(x) for x in raw["p_hiv_deaths"].sum(axis=(0, 1))],
    }
