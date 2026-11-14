from pathlib import Path

import pytest

FIXTURES = Path(__file__).resolve().parents[3] / "fixtures" / "pjnz"
FIXTURE_NAMES = [
    "Azerbaijan",
    "Botswana",
    "DRC",
    "Ethiopia",
    "Ghana",
    "SouthAfrica",
    "Zambia",
    "Zimbabwe",
]


def fixture_params():
    """One pytest param per known fixture; skipped (not failed) when the PJNZ is absent."""
    out = []
    for name in FIXTURE_NAMES:
        path = FIXTURES / f"{name}.PJNZ"
        out.append(
            pytest.param(
                path,
                id=name,
                marks=pytest.mark.skipif(not path.exists(), reason=f"{path.name} not present"),
            )
        )
    return out


@pytest.fixture(scope="session")
def south_africa_baseline():
    from importer.pjnz import import_pjnz_file

    return import_pjnz_file(FIXTURES / "SouthAfrica.PJNZ")
