from datetime import UTC, datetime, timedelta

import pytest
from rest_framework.test import APIClient

from trips import views
from trips.services.planner import PlanError
from trips.services.providers import NoRouteFound


@pytest.fixture
def client():
    return APIClient()


def body(**overrides):
    dep = (datetime.now(UTC) + timedelta(hours=2)).isoformat()
    return {
        "origin": {"label": "Denver, CO", "lat": 39.74, "lon": -104.99},
        "destination": {"label": "Salt Lake City, UT", "lat": 40.76, "lon": -111.89},
        "departure": dep,
        "load_lb": 35_000,
        "interval_miles": 25,
    } | overrides


def test_plan_passes_validated_input_to_the_planner(client, monkeypatch):
    seen = {}

    def fake_build_plan(**kw):
        seen.update(kw)
        return {"ok": True}

    monkeypatch.setattr(views, "build_plan", fake_build_plan)
    resp = client.post("/api/plan", body(), format="json")
    assert resp.status_code == 200
    assert seen["interval_miles"] == 25 and seen["load_lb"] == 35_000 and seen["include_hos"] is True
    assert seen["origin"].label == "Denver, CO"


@pytest.mark.parametrize(
    "override",
    [
        {"interval_miles": 30},
        {"load_lb": -1},
        {"load_lb": 120_000},
        {"departure": "tomorrow"},
        {"destination": {"label": "Denver", "lat": 39.74, "lon": -104.99}},
    ],
)
def test_plan_rejects_bad_input(client, override):
    assert client.post("/api/plan", body(**override), format="json").status_code == 400


@pytest.mark.parametrize(("exc", "code"), [(PlanError("x"), 400), (NoRouteFound("x"), 404)])
def test_plan_maps_service_errors(client, monkeypatch, exc, code):
    def boom(**kw):
        raise exc

    monkeypatch.setattr(views, "build_plan", boom)
    resp = client.post("/api/plan", body(), format="json")
    assert resp.status_code == code
    assert resp.json()["detail"] == "x"


def test_heatmap_validates_routes(client):
    assert client.post("/api/heatmap", {"routes": [], "load_lb": 1000}, format="json").status_code == 400
    assert client.post("/api/heatmap", {"routes": [[[1, 2]]], "load_lb": 1000}, format="json").status_code == 400


def test_health(client):
    assert client.get("/api/health").json() == {"ok": True}


@pytest.mark.parametrize("path", ["/api", "/api/nope", "/assets/index-old123.js"])
def test_spa_fallback_does_not_swallow_api_or_asset_paths(client, path):
    assert client.get(path).status_code == 404
