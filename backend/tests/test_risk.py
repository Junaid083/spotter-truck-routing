import pytest

from trips.services.risk import Risk, apply_load_rules, assess, classify_rain, classify_snow, classify_wind

L, M, H, S, N = Risk.LOW, Risk.MODERATE, Risk.HIGH, Risk.SEVERE, Risk.NO_TRAVEL


@pytest.mark.parametrize(
    ("mph", "expected"),
    [(0, L), (24.9, L), (25, M), (34, M), (34.9, M), (35, H), (44.9, H), (45, S), (54.9, S), (55, N), (80, N)],
)
def test_wind_thresholds(mph, expected):
    assert classify_wind(mph) == expected


@pytest.mark.parametrize(
    ("inches", "expected"),
    [
        (0, L),
        (0.099, L),
        (0.10, M),
        (0.249, M),
        (0.25, H),  # listed under both Moderate and High: the lower bound wins -> High
        (0.499, H),
        (0.50, S),
        (1.00, S),  # spec says ">1.00" for No Travel, so exactly 1.00 is still Severe
        (1.001, N),
    ],
)
def test_rain_thresholds(inches, expected):
    assert classify_rain(inches) == expected


@pytest.mark.parametrize(
    ("inches", "expected"),
    [(0, L), (0.49, L), (0.5, M), (0.99, M), (1.0, H), (1.99, H), (2.0, S), (3.0, S), (3.01, N)],
)
def test_snow_thresholds(inches, expected):
    assert classify_snow(inches) == expected


@pytest.mark.parametrize(
    ("wind", "load", "expected"),
    [
        (S, 30_000, S),  # exactly 30,000 lb is not "> 30,000"
        (S, 30_001, N),
        (H, 40_000, H),
        (H, 40_001, S),
        (H, 30_001, H),  # the 30k rule only applies to 45-54 mph
        (M, 80_000, M),  # no load rule below 35 mph
        (L, 80_000, L),
        (N, 0, N),  # >=55 mph is No Travel even when empty
    ],
)
def test_load_rules(wind, load, expected):
    assert apply_load_rules(wind, load) == expected


def test_load_rules_from_raw_wind():
    assert assess(50, 0, 0, 35_000).level == N
    assert assess(50, 0, 0, 25_000).level == S
    assert assess(40, 0, 0, 45_000).level == S
    assert assess(40, 0, 0, 45_000).load_adjusted is True
    assert assess(40, 0, 0, 10_000).load_adjusted is False
    assert assess(60, 0, 0, 0).level == N


def test_overall_level_is_the_worst_condition():
    a = assess(wind_mph=20, rain_in_hr=0.3, snow_in_hr=1.5, load_lb=20_000)
    assert a.level == H
    assert set(a.drivers) == {"rain", "snow"}


def test_low_has_no_drivers():
    assert assess(5, 0, 0, 40_000).drivers == []
