import base64
import gzip
import json

import numpy as np
import pytest

from importer.demo import PERIOD, with_female_hrh_prep
from importer.indicators import compute_indicators
from importer.reference import REFERENCE_DIR, reference_document, run_baseline, run_native

SA_REF = REFERENCE_DIR / "SouthAfrica.json.gz"


def unpack(d):
    return np.frombuffer(base64.b64decode(d["data"]), dtype="<f8").reshape(d["shape"], order="F")


def test_committed_south_africa_reference_matches_a_fresh_native_run(south_africa_baseline):
    assert SA_REF.exists(), "regenerate: uv run python -m importer.reference SouthAfrica.PJNZ"
    ref = json.loads(gzip.decompress(SA_REF.read_bytes()))
    fresh = reference_document(south_africa_baseline, run_baseline(south_africa_baseline))
    assert ref["country"] == "ZAF"
    assert ref["years"][0] == 1970 and ref["years"][-1] == 2050
    assert ref["goalsBaseYear"] == 2025
    assert set(ref["raw"]) == set(fresh["raw"])
    for k in ref["raw"]:
        np.testing.assert_allclose(unpack(ref["raw"][k]), unpack(fresh["raw"][k]), rtol=1e-12)
    for k, series in ref["indicators"].items():
        a = np.array([np.nan if x is None else x for x in series])
        b = np.array([np.nan if x is None else x for x in fresh["indicators"][k]])
        np.testing.assert_allclose(a, b, rtol=1e-9, equal_nan=True)


def test_indicator_formulas_on_hand_made_arrays():
    n_ages, n_years = 81, 3
    z = lambda *s: np.zeros(s)  # noqa: E731
    raw = {
        "p_totpop": np.ones((n_ages, 2, n_years)),
        "p_hivpop": z(n_ages, 2, n_years),
        "p_infections": z(n_ages, 2, n_years),
        "p_hiv_deaths": z(n_ages, 2, n_years),
        "h_artpop": np.ones((3, 7, 66, 2, n_years)),
        "hc1_artpop": np.ones((3, 7, 5, 2, n_years)),
        "hc2_artpop": np.ones((3, 6, 10, 2, n_years)),
    }
    raw["p_hivpop"][15:50, :, :] = 0.1  # 35 ages * 2 sexes * 0.1 = 7 of 70 => 10%
    raw["p_infections"][20, 0, 1] = 5.0
    raw["p_infections"][3, 1, 1] = 2.0  # child: counted in new infections, not 15-49 incidence
    raw["p_hiv_deaths"][:, :, 2] = 1.0
    ind = compute_indicators(raw)
    assert ind["newInfections"] == [0.0, 7.0, 0.0]
    assert ind["prevalence15to49"] == pytest.approx([10.0, 10.0, 10.0])
    # susceptible 15-49 at previous year-end = 70 - 7 = 63
    assert ind["incidence15to49"][0] is None
    assert ind["incidence15to49"][1] == pytest.approx(5 / 63 * 1000)
    assert ind["numberOnArt"][0] == 3 * 7 * 66 * 2 + 3 * 7 * 5 * 2 + 3 * 6 * 10 * 2
    assert ind["aidsDeaths"] == [0.0, 0.0, 162.0]


def test_prep_scenario_reduces_infections_in_south_africa(south_africa_baseline):
    b = south_africa_baseline
    m = b.metadata
    a, z = PERIOD
    sl = slice(a - m["firstYear"], z - m["firstYear"] + 1)
    base = run_native(b.params, m["firstYear"], m["finalYear"])["p_infections"][..., sl].sum()
    scen_params = with_female_hrh_prep(b.params, m["firstYear"], m["goalsBaseYear"])
    scen = run_native(scen_params, m["firstYear"], m["finalYear"])["p_infections"][..., sl].sum()
    assert scen < base
    # the helper must not mutate the Baseline
    assert b.params["prep_method_mix"][1, 3, 0, 60] == 0.0
