import pytest

from trips.services import hos
from trips.services.checkpoints import place_checkpoints
from trips.services.geometry import METERS_PER_MILE, haversine_m, offset_point, simplify
from trips.services.route_model import RawRoute

H = 3600


# --- hours of service -------------------------------------------------------------------------


def test_short_trip_needs_no_stops():
    assert hos.stops_for(7.5 * H) == []


def test_trip_of_exactly_eight_hours_needs_no_break():
    assert hos.stops_for(8 * H) == []


def test_break_after_eight_hours_of_driving():
    assert [(s.kind, s.drive_s) for s in hos.stops_for(10 * H)] == [("break", 8 * H)]


def test_long_trip_gets_breaks_and_rests():
    stops = hos.stops_for(25 * H)
    assert [(s.kind, s.drive_s / H) for s in stops] == [
        ("break", 8),
        ("rest", 11),
        ("break", 19),
        ("rest", 22),
    ]


def test_elapsed_time_adds_stops_already_taken():
    stops = hos.stops_for(25 * H)
    assert hos.elapsed_s(5 * H, stops) == 5 * H
    assert hos.elapsed_s(8 * H, stops) == 8 * H  # arrives, then takes the break
    assert hos.elapsed_s(9 * H, stops) == 9.5 * H
    assert hos.elapsed_s(12 * H, stops) == 12 * H + 0.5 * H + 10 * H


def test_hos_can_be_disabled():
    assert hos.stops_for(25 * H, enabled=False) == []


# --- route model and checkpoints ----------------------------------------------------------------


def straight_route(miles: float, mph: float = 60, points: int = 200) -> RawRoute:
    """A straight north-bound route along the meridian, driven at a constant speed."""
    deg = miles * METERS_PER_MILE / 111_195
    coords = [(-100.0, 35.0 + deg * i / (points - 1)) for i in range(points)]
    r = RawRoute(coords=coords, drive_s=[0.0] * points)
    r.drive_s = [d / METERS_PER_MILE / mph * 3600 for d in r.cum_m]
    return r


def test_checkpoints_every_interval_plus_destination():
    r = straight_route(103)
    cps = place_checkpoints(r, 25)
    assert [round(c.mile) for c in cps] == [0, 25, 50, 75, 100, 103]


def test_covered_miles_add_up_to_route_length():
    r = straight_route(103)
    for interval in (10, 25, 50):
        cps = place_checkpoints(r, interval)
        assert sum(c.covered_miles for c in cps) == pytest.approx(r.distance_m / METERS_PER_MILE)


def test_checkpoint_positions_and_times_match_their_mileage():
    r = straight_route(100, mph=50)
    cp = place_checkpoints(r, 50)[1]
    assert haversine_m(r.coords[0], cp.position) / METERS_PER_MILE == pytest.approx(50, abs=0.01)
    assert cp.drive_s == pytest.approx(3600, rel=1e-3)  # 50 miles at 50 mph


def test_distance_at_drive_time_inverts_drive_time_at_distance():
    r = straight_route(300, mph=55)
    d = 123 * METERS_PER_MILE
    assert r.distance_at_drive_s(r.drive_s_at(d)) == pytest.approx(d, rel=1e-6)


def test_route_needs_matching_times():
    with pytest.raises(ValueError):
        RawRoute(coords=[(0, 0), (1, 1)], drive_s=[0.0])


# --- geometry ------------------------------------------------------------------------------------


def test_haversine_known_distance():
    # Denver to Salt Lake City, ~371 miles great-circle.
    miles = haversine_m((-104.99, 39.74), (-111.89, 40.76)) / METERS_PER_MILE
    assert miles == pytest.approx(371, abs=3)


def test_simplify_keeps_ends_and_drops_collinear_points():
    line = [(0.0, i / 10) for i in range(11)]
    assert simplify(line, 0.001) == [line[0], line[-1]]


def test_offset_point_moves_sideways():
    origin, dest = (-100.0, 35.0), (-100.0, 36.0)  # due north
    left = offset_point(origin, dest, 0.5, 10_000)
    assert left[0] < -100.0  # left of north is west
    assert left[1] == pytest.approx(35.5)
