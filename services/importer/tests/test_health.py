from fastapi.testclient import TestClient

from importer.app import app

client = TestClient(app)


def test_health_reports_pinned_package_versions():
    body = client.get("/health").json()
    assert body["status"] == "ok"
    assert body["packages"] == {
        "avenir-spectrum-import-pjnz": "0.1.16",
        "avenir-spectrum-common": "0.1.26",
        "leapfrog-goals": "1.0.7",
    }
