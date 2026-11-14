"""Versions of the packages the importer depends on (recorded in Baseline metadata)."""

from __future__ import annotations

from importlib.metadata import PackageNotFoundError, version

TRACKED_PACKAGES = ("avenir-spectrum-import-pjnz", "avenir-spectrum-common", "leapfrog-goals")


def package_versions() -> dict[str, str | None]:
    out: dict[str, str | None] = {}
    for name in TRACKED_PACKAGES:
        try:
            out[name] = version(name)
        except PackageNotFoundError:
            out[name] = None
    return out
