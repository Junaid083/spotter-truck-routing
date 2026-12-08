"""Routing provider response parsing, with HTTP mocked."""

import pytest
import responses
from django.test import override_settings

from trips.services.geometry import METERS_PER_MILE
from trips.services.providers import get_provider
from trips.services.providers.base import NoRouteFound
from trips.services.providers.osrm import OsrmProvider
from trips.services.providers.tomtom import TomTomProvider

ORIGIN, DEST = (-105.0, 40.0), (-105.0, 40.2)


def osrm_route(coords, durations, distances, refs):
    return {
        "geometry": {"coordinates": coords},
        "legs": [
            {
                "annotation": {"duration": durations, "distance": distances},
                "steps": [{"ref": ref, "distance": d} for ref, d in refs],
            }
        ],
    }


@responses.activate
def test_osrm_caps_speed_and_names_route_by_main_highway():
    coords = [[-105.0, 40.0], [-105.0, 40.1], [-105.0, 40.2]]
    seg_m = 11_120.0
    # First segment driven at ~90 mph by the car profile: capped to 65 mph. Second at 40 mph: kept.
    fast = seg_m / (90 * METERS_PER_MILE / 3600)
    slow = seg_m / (40 * METERS_PER_MILE / 3600)
    responses.get(
        "https://router.project-osrm.org/route/v1/driving/-105.000000,40.000000;-105.000000,40.200000",
        json={
            "code": "Ok",
            "routes": [osrm_route(coords, [fast, slow], [seg_m, seg_m], [("I 25", 20_000), ("US 36;CO 7", 2_000)])],
        },
    )
    [route] = OsrmProvider().routes(ORIGIN, DEST, 30_000)
    capped = seg_m / (65 * METERS_PER_MILE / 3600)
    assert route.drive_s == pytest.approx([0, capped, capped + slow])
    assert route.name == "I-25, US-36"
    assert route.source == "primary"


@responses.activate
def test_osrm_no_route():
    responses.get(
        "https://router.project-osrm.org/route/v1/driving/-105.000000,40.000000;-105.000000,40.200000",
        json={"code": "NoRoute", "routes": []},
    )
    with pytest.raises(NoRouteFound):
        OsrmProvider().routes(ORIGIN, DEST, 30_000)


@responses.activate
def test_tomtom_truck_request_and_time_interpolation():
    points = [{"latitude": 40.0 + i * 0.05, "longitude": -105.0} for i in range(5)]
    responses.get(
        "https://api.tomtom.com/routing/1/calculateRoute/40.000000,-105.000000:40.200000,-105.000000/json",
        json={
            "routes": [
                {
                    "summary": {"travelTimeInSeconds": 1000},
                    "legs": [{"points": points}],
                    "guidance": {
                        "instructions": [
                            {"pointIndex": 0, "travelTimeInSeconds": 0, "roadNumbers": ["I-25"]},
                            {"pointIndex": 2, "travelTimeInSeconds": 800, "roadNumbers": ["I-25"]},
                            {"pointIndex": 4, "travelTimeInSeconds": 1000},
                        ]
                    },
                }
            ]
        },
    )
    [route] = TomTomProvider("k").routes(ORIGIN, DEST, 40_000)
    q = responses.calls[0].request.url
    assert "travelMode=truck" in q and "vehicleWeight=18144" in q and "maxAlternatives=2" in q
    # Point 1 is halfway (by distance) between anchors 0 (0 s) and 2 (800 s).
    assert route.drive_s == pytest.approx([0, 400, 800, 900, 1000], abs=1)
    assert route.name == "I-25"


def test_provider_choice_follows_the_key():
    with override_settings(TOMTOM_API_KEY=""):
        assert get_provider().name == "osrm"
    with override_settings(TOMTOM_API_KEY="abc"):
        assert get_provider().name == "tomtom"
