"""Weather risk classification, straight from the assessment's risk and load rules.

Boundary convention (the PDF's ranges share their edges, e.g. rain 0.25 is listed under both
Moderate and High): a value AT a lower bound belongs to the higher level, so ranges are
half-open ``[low, high)``. The spec's explicit operators win where it gives them: wind ``>=55`` is
No Travel, rain ``>1.00`` and snow ``>3.0`` are No Travel, so exactly 1.00 in/hr rain and exactly
3.0 in/hr snow are still Severe.
"""

from __future__ import annotations

from dataclasses import dataclass
from enum import IntEnum


class Risk(IntEnum):
    LOW = 0
    MODERATE = 1
    HIGH = 2
    SEVERE = 3
    NO_TRAVEL = 4

    @property
    def label(self) -> str:
        return self.name.replace("_", " ").title()


# Load-rule weights, in pounds. "> 30,000 lb" means strictly more than.
SEVERE_WIND_NO_TRAVEL_LOAD_LB = 30_000
HIGH_WIND_SEVERE_LOAD_LB = 40_000


def classify_wind(mph: float) -> Risk:
    if mph >= 55:
        return Risk.NO_TRAVEL
    if mph >= 45:
        return Risk.SEVERE
    if mph >= 35:
        return Risk.HIGH
    if mph >= 25:
        return Risk.MODERATE
    return Risk.LOW


def classify_rain(in_per_hr: float) -> Risk:
    if in_per_hr > 1.00:
        return Risk.NO_TRAVEL
    if in_per_hr >= 0.50:
        return Risk.SEVERE
    if in_per_hr >= 0.25:
        return Risk.HIGH
    if in_per_hr >= 0.10:
        return Risk.MODERATE
    return Risk.LOW


def classify_snow(in_per_hr: float) -> Risk:
    if in_per_hr > 3.0:
        return Risk.NO_TRAVEL
    if in_per_hr >= 2.0:
        return Risk.SEVERE
    if in_per_hr >= 1.0:
        return Risk.HIGH
    if in_per_hr >= 0.5:
        return Risk.MODERATE
    return Risk.LOW


def apply_load_rules(wind_risk: Risk, load_lb: float) -> Risk:
    """Raise the wind level for heavy loads. Never lowers it.

    - >=55 mph is already No Travel for any load (handled by ``classify_wind``).
    - 45-54 mph (Severe) with more than 30,000 lb becomes No Travel.
    - 35-44 mph (High) with more than 40,000 lb becomes Severe.
    """
    if wind_risk == Risk.SEVERE and load_lb > SEVERE_WIND_NO_TRAVEL_LOAD_LB:
        return Risk.NO_TRAVEL
    if wind_risk == Risk.HIGH and load_lb > HIGH_WIND_SEVERE_LOAD_LB:
        return Risk.SEVERE
    return wind_risk


@dataclass(frozen=True)
class Assessment:
    level: Risk
    wind: Risk
    rain: Risk
    snow: Risk
    load_adjusted: bool  # True when the load rules raised the wind level

    @property
    def drivers(self) -> list[str]:
        """Which conditions set the final level (empty when everything is Low)."""
        if self.level == Risk.LOW:
            return []
        return [
            name for name, risk in (("wind", self.wind), ("rain", self.rain), ("snow", self.snow)) if risk == self.level
        ]


def assess(wind_mph: float, rain_in_hr: float, snow_in_hr: float, load_lb: float) -> Assessment:
    """Overall risk at one point and hour: the worst of wind (after load rules), rain and snow."""
    base_wind = classify_wind(wind_mph)
    wind = apply_load_rules(base_wind, load_lb)
    rain = classify_rain(rain_in_hr)
    snow = classify_snow(snow_in_hr)
    return Assessment(
        level=max(wind, rain, snow),
        wind=wind,
        rain=rain,
        snow=snow,
        load_adjusted=wind != base_wind,
    )
