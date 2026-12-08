"""Weather client, alternatives and heatmap, with HTTP mocked."""

from datetime import UTC, datetime, timedelta

import pytest
import responses

from trips.services import alternatives, heatmap, weather

from .helpers import CALM, FakeProvider, fake_forecasts, line_route

START = datetime(2026, 12, 7, 0, tzinfo=UTC)


def om_location(day_start: datetime, hours=24, wind=10.0):
    return {
        "hourly": {
            "time": [int((day_start + timedelta(hours=h)).timestamp()) for h in range(hours)],
            "wind_speed_10m": [wind] * hours,
            "wind_gusts_10m": [wind + 5] * hours,
            "rain": [0.0] * hours,
            "showers": [0.0] * hours,
            "snowfall": [None] * hours,  # nulls happen at the edge of the forecast range
        }
    }


@responses.activate
def test_weather_parses_batches_and_caches():
    responses.get("https://api.open-meteo.com/v1/forecast", json=[om_location(START), om_location(START, wind=40)])
    cells = {weather.to_cell(40.04, -105.01), weather.to_cell(41.0, -106.0)}
    first = weather.get_forecasts(cells, START, START + timedelta(hours=5))
    s, hour = weather.sample_at(first, (41.0, -106.0), START + timedelta(hours=3, minutes=20))
    assert s.wind_mph == 40 and s.snow_in_hr == 0.0
    assert hour == START + timedelta(hours=3)

    # Same cells again: served from the cache, no second HTTP call.
    weather.get_forecasts(cells, START, START + timedelta(hours=5))
    assert len(responses.calls) == 1
    q = responses.calls[0].request.url
    assert "wind_speed_unit=mph" in q and "precipitation_unit=inch" in q


@responses.activate
def test_weather_error_is_reported():
    responses.get("https://api.open-meteo.com/v1/forecast", status=429)
    with pytest.raises(weather.WeatherUnavailable):
        weather.get_forecasts({(40.0, -105.0)}, START, START)


def test_to_cell_snaps_to_tenth_degree():
    assert weather.to_cell(40.04, -105.06) == (40.0, -105.1)


def test_sample_at_rounds_to_nearest_hour():
    f = fake_forecasts(lambda c, h: weather.Sample(h.hour, 0, 0, 0))({(1.0, 1.0)}, START, START)
    assert weather.sample_at(f, (1.0, 1.0), START + timedelta(hours=4, minutes=29))[0].wind_mph == 4
    assert weather.sample_at(f, (1.0, 1.0), START + timedelta(hours=4, minutes=31))[0].wind_mph == 5


# --- alternatives -------------------------------------------------------------------------------

ORIG, D = (-100.0, 35.0), (-100.0, 38.0)


def test_router_alternatives_used_when_three_exist():
    p = FakeProvider([line_route(ORIG, D), line_route(ORIG, (-101.5, 38.0)), line_route(ORIG, (-98.5, 38.0))])
    assert len(alternatives.three_routes(p, ORIG, D, 20_000)) == 3
    assert p.via_calls == 0


def test_via_points_fill_missing_alternatives_and_skip_duplicates():
    main = line_route(ORIG, D)
    duplicate = line_route(ORIG, D, mph=59)  # same road
    too_slow = line_route(ORIG, (-102.0, 38.0), mph=20)
    good = line_route(ORIG, (-101.5, 38.0), source="via-point")
    slower_good = line_route(ORIG, (-98.5, 38.0), mph=50, source="via-point")
    p = FakeProvider([main, duplicate], via=[too_slow, slower_good, good, None, None, None])
    routes = alternatives.three_routes(p, ORIG, D, 20_000)
    assert routes[0] is main
    assert routes[1] is good  # the fastest distinct detour is preferred
    assert duplicate not in routes and too_slow not in routes


def test_alternatives_are_cached():
    p = FakeProvider([line_route(ORIG, D), line_route(ORIG, (-101.5, 38.0)), line_route(ORIG, (-98.5, 38.0))])
    alternatives.three_routes(p, ORIG, D, 20_000)
    p._routes = []
    assert len(alternatives.three_routes(p, ORIG, D, 20_000)) == 3


# --- heatmap ------------------------------------------------------------------------------------


def test_heatmap_grid_stays_within_budget_and_near_the_route():
    long_line = [(-120.0 + i * 0.5, 40.0) for i in range(41)]  # ~1,050 miles east-west
    spacing, pts = heatmap.choose_grid([long_line])
    assert 0 < len(pts) <= heatmap.MAX_POINTS
    assert all(abs(lat - 40.0) <= 0.7 for _, lat in pts)


def test_heatmap_frames_are_flat_and_complete(monkeypatch):
    monkeypatch.setattr(
        weather, "get_forecasts", fake_forecasts(lambda c, h: weather.Sample(50, 60, 0, 0) if h.hour == 3 else CALM)
    )
    out = heatmap.build_heatmap([[(-100.0, 35.0), (-100.0, 36.0)]], 35_000, now=START + timedelta(minutes=10))
    n = out["count"]
    assert out["hours"] == 49
    assert len(out["points"]) == 2 * n
    assert len(out["risk"]) == len(out["wind_mph"]) == 49 * n
    assert set(out["risk"][3 * n : 4 * n]) == {4}  # hour 3: 50 mph + 35,000 lb -> No Travel
    assert set(out["risk"][:n]) == {0}
