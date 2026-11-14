"""The frozen state space used by the in-browser importer must match the native one."""

from importer.goals_ss import get_goals_ss


def test_frozen_goals_ss_matches_native():
    from leapfrog_goals import get_goals_ss as native

    frozen, nat = get_goals_ss(), native()
    assert set(frozen) == set(nat)
    for k in nat:
        a, b = frozen[k], nat[k]
        a = list(a) if isinstance(a, list | tuple) else a
        b = b.tolist() if hasattr(b, "tolist") else (list(b) if isinstance(b, list | tuple) else b)
        assert a == b, k
