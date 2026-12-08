"""Rank routes and explain the recommendation.

Order, from the assessment: fewest Severe miles, then fewest High miles, then lowest average risk,
then shortest travel time. The spec doesn't place No Travel; any route with No Travel miles is
ranked below every route without them (and by fewest No Travel miles among themselves), because
the rules say the truck must not drive there at all.

Values are rounded before comparing (0.1 mile, 0.01 risk, 1 minute) so floating-point noise can't
decide a tie that a person would call equal.
"""

from __future__ import annotations

from dataclasses import dataclass

from .risk import Risk


@dataclass(frozen=True)
class RouteScore:
    route_id: str
    miles_by_level: dict[Risk, float]
    avg_risk: float  # mile-weighted, Low=0 .. No Travel=4
    trip_s: float  # departure to arrival, including any HOS stops

    @property
    def no_travel_miles(self) -> float:
        return self.miles_by_level.get(Risk.NO_TRAVEL, 0.0)

    @property
    def severe_miles(self) -> float:
        return self.miles_by_level.get(Risk.SEVERE, 0.0)

    @property
    def high_miles(self) -> float:
        return self.miles_by_level.get(Risk.HIGH, 0.0)


@dataclass(frozen=True)
class Criterion:
    key: str
    label: str
    unit: str

    def value(self, s: RouteScore) -> float:
        match self.key:
            case "no_travel_miles":
                return round(s.no_travel_miles, 1)
            case "severe_miles":
                return round(s.severe_miles, 1)
            case "high_miles":
                return round(s.high_miles, 1)
            case "avg_risk":
                return round(s.avg_risk, 2)
            case "trip_minutes":
                return round(s.trip_s / 60)
        raise KeyError(self.key)


CRITERIA: tuple[Criterion, ...] = (
    Criterion("no_travel_miles", "No Travel miles", "mi"),
    Criterion("severe_miles", "Severe miles", "mi"),
    Criterion("high_miles", "High miles", "mi"),
    Criterion("avg_risk", "Average risk", ""),
    Criterion("trip_minutes", "Travel time", "min"),
)


def sort_key(s: RouteScore) -> tuple[float, ...]:
    return tuple(c.value(s) for c in CRITERIA)


def rank(scores: list[RouteScore]) -> list[RouteScore]:
    """Best first. Python's sort is stable, so exact ties keep the router's own order."""
    return sorted(scores, key=sort_key)


@dataclass(frozen=True)
class Comparison:
    """Why the winner beat one other route: the first criterion where they differ."""

    other_id: str
    criterion: str
    label: str
    winner_value: float
    other_value: float
    unit: str


def decide(winner: RouteScore, other: RouteScore) -> Comparison | None:
    for c in CRITERIA:
        a, b = c.value(winner), c.value(other)
        if a != b:
            return Comparison(other.route_id, c.key, c.label, a, b, c.unit)
    return None  # identical on every criterion


def explain(ranked: list[RouteScore]) -> list[Comparison | None]:
    """For every route after the winner, the deciding criterion."""
    winner = ranked[0]
    return [decide(winner, other) for other in ranked[1:]]
