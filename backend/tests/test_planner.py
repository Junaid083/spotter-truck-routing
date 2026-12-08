from datetime import UTC, datetime, timedelta

import pytest

from trips.services import planner, weather
from trips.services.planner import Place, PlanError, build_plan

from .helpers import CALM, FakeProvider, fake_forecasts, line_route

NOW = datetime(2026, 12, 7, 12, 0, tzinfo=UTC)
ORIGIN = Place("Origin", -100.0, 35.0)
DEST = Place("Dest", -100.0, 38.0)

# Three routes: straight north (fast), and two bowed ones that pass west/east of it.
NORTH = line_route((-100.0, 35.0), (-100.0, 38.0), mph=60, name="I-1")
WEST = line_route((-100.0, 35.0), (-101.5, 38.0), mph=60, name="US-2")
EAST = line_route((-100.0, 35.0), (-98.5, 38.0), mph=55, name="US-3")


@pytest.fixture
def provider(monkeypatch):
    p = FakeProvider([NORTH, WEST, EAST])
    monkeypatch.setattr(planner, "get_provider", lambda: p)
    return p


def windy_where(predicate, mph):
    def sample(cell, hour):
        return weather.Sample(mph, mph + 10, 0, 0) if predicate(cell, hour) else CALM

    return sample


def plan(monkeypatch, sample_fn, **kw):
    monkeypatch.setattr(weather, "get_forecasts", fake_forecasts(sample_fn))
    args = {
        "origin": ORIGIN,
        "dest": DEST,
        "departure": NOW + timedelta(hours=1),
        "load_lb": 20_000,
        "interval_miles": 10,
        "now": NOW,
    } | kw
    return build_plan(**args)


def test_calm_weather_recommends_the_fastest_route(monkeypatch, provider):
    result = plan(monkeypatch, lambda c, h: CALM)
    assert result["recommendation"]["route_id"] == "A"
    assert [r["rank"] for r in result["routes"]] == [1, 2, 3]
    assert "fastest" in result["recommendation"]["headline"]


def test_storm_on_the_fast_route_moves_the_recommendation(monkeypatch, provider):
    # Severe wind along the straight route only (cells right on lon -100).
    result = plan(monkeypatch, windy_where(lambda c, h: c[1] == -100.0 and c[0] > 35.5, 50))
    best = result["recommendation"]
    assert best["route_id"] != "A"
    route_a = next(r for r in result["routes"] if r["id"] == "A")
    assert route_a["summary"]["miles_by_level"]["SEVERE"] > 0
    reason_vs_a = next(r for r in best["reasons"] if r["other_id"] == "A")
    assert reason_vs_a["criterion"] == "severe_miles"


def test_heavy_load_turns_severe_wind_into_no_travel(monkeypatch, provider):
    storm = windy_where(lambda c, h: c[1] == -100.0 and c[0] > 35.5, 50)
    light = plan(monkeypatch, storm, load_lb=20_000)
    heavy = plan(monkeypatch, storm, load_lb=35_000)
    a_light = next(r for r in light["routes"] if r["id"] == "A")
    a_heavy = next(r for r in heavy["routes"] if r["id"] == "A")
    assert a_light["summary"]["miles_by_level"]["NO_TRAVEL"] == 0
    assert a_heavy["summary"]["miles_by_level"]["NO_TRAVEL"] > 0
    assert a_heavy["rank"] == 3
    assert any(cp["load_adjusted"] for cp in a_heavy["checkpoints"])


def test_weather_is_read_at_the_trucks_arrival_hour(monkeypatch, provider):
    departure = NOW + timedelta(hours=1)
    # A storm everywhere, but only from 2 hours after departure.
    storm_start = departure + timedelta(hours=2)
    result = plan(monkeypatch, windy_where(lambda c, h: h >= storm_start, 40), departure=departure)
    for route in result["routes"]:
        for cp in route["checkpoints"]:
            eta = datetime.fromisoformat(cp["eta"])
            expect_storm = datetime.fromisoformat(cp["forecast_hour"]) >= storm_start
            assert (cp["risk"] == "HIGH") == expect_storm, (eta, cp["risk"])
        # The first checkpoint is at departure, before the storm; the last is after.
        assert route["checkpoints"][0]["risk"] == "LOW"
        assert route["checkpoints"][-1]["risk"] == "HIGH"


def test_checkpoint_count_follows_the_interval(monkeypatch, provider):
    r10 = plan(monkeypatch, lambda c, h: CALM, interval_miles=10)
    r50 = plan(monkeypatch, lambda c, h: CALM, interval_miles=50)
    a10 = next(r for r in r10["routes"] if r["id"] == "A")
    a50 = next(r for r in r50["routes"] if r["id"] == "A")
    assert len(a10["checkpoints"]) > len(a50["checkpoints"])
    assert sum(cp["covered_miles"] for cp in a10["checkpoints"]) == pytest.approx(a10["distance_miles"], abs=0.1)


def test_hos_stops_delay_arrival(monkeypatch):
    long_route = line_route((-100.0, 30.0), (-100.0, 40.0), mph=60)  # ~690 mi, ~11.5 h driving
    p = FakeProvider([long_route])
    monkeypatch.setattr(planner, "get_provider", lambda: p)
    with_hos = plan(monkeypatch, lambda c, h: CALM, include_hos=True)
    without = plan(monkeypatch, lambda c, h: CALM, include_hos=False)
    assert with_hos["routes"][0]["trip_hours"] == pytest.approx(without["routes"][0]["trip_hours"] + 10.5, abs=0.01)
    assert [s["kind"] for s in with_hos["routes"][0]["stops"]] == ["break", "rest"]


def test_all_routes_unsafe_is_flagged(monkeypatch, provider):
    result = plan(monkeypatch, lambda c, h: weather.Sample(60, 70, 0, 0))
    assert result["recommendation"]["safe"] is False
    assert any("No Travel" in w for w in result["warnings"])


def test_departure_in_the_past_is_rejected(monkeypatch, provider):
    with pytest.raises(PlanError):
        plan(monkeypatch, lambda c, h: CALM, departure=NOW - timedelta(hours=3))


def test_departure_beyond_forecast_is_rejected(monkeypatch, provider):
    with pytest.raises(PlanError):
        plan(monkeypatch, lambda c, h: CALM, departure=NOW + timedelta(days=20))


def test_timeline_is_monotonic(monkeypatch, provider):
    result = plan(monkeypatch, lambda c, h: CALM)
    for r in result["routes"]:
        times = [t for _, t in r["timeline"]]
        miles = [m for m, _ in r["timeline"]]
        assert times == sorted(times)
        assert miles == sorted(miles)
