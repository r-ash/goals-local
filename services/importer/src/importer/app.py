"""FastAPI app for the PJNZ importer service."""

from importlib.metadata import PackageNotFoundError, version

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

TRACKED_PACKAGES = ("avenir-spectrum-import-pjnz", "avenir-spectrum-common", "leapfrog-goals")


def package_versions() -> dict[str, str | None]:
    out: dict[str, str | None] = {}
    for name in TRACKED_PACKAGES:
        try:
            out[name] = version(name)
        except PackageNotFoundError:
            out[name] = None
    return out


app = FastAPI(title="lf-local importer")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


@app.get("/health")
def health() -> dict[str, object]:
    return {"status": "ok", "packages": package_versions()}
