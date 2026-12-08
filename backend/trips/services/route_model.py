"""Provider-neutral route shape that the rest of the pipeline works on."""

from __future__ import annotations

from bisect import bisect_left
from dataclasses import dataclass, field

from .geometry import LonLat, cumulative_distances


@dataclass
class RawRoute:
    """One route as a routing API returned it.

    ``drive_s[i]`` is the cumulative driving time in seconds to reach ``coords[i]``, so ETAs along
    the route follow the router's own per-segment speeds rather than an average speed.
    """

    coords: list[LonLat]
    drive_s: list[float]
    name: str = ""
    source: str = ""  # "primary", "alternative" or "via-point"
    cum_m: list[float] = field(init=False)

    def __post_init__(self) -> None:
        if len(self.coords) < 2 or len(self.coords) != len(self.drive_s):
            raise ValueError("A route needs at least two points and one time per point.")
        self.cum_m = cumulative_distances(self.coords)

    @property
    def distance_m(self) -> float:
        return self.cum_m[-1]

    @property
    def total_drive_s(self) -> float:
        return self.drive_s[-1]

    def drive_s_at(self, distance_m: float) -> float:
        """Driving time to reach ``distance_m`` along the route (linear within a segment)."""
        cum = self.cum_m
        if distance_m <= 0:
            return 0.0
        if distance_m >= cum[-1]:
            return self.drive_s[-1]
        i = bisect_left(cum, distance_m)
        seg = cum[i] - cum[i - 1]
        t = 0.0 if seg == 0 else (distance_m - cum[i - 1]) / seg
        return self.drive_s[i - 1] + (self.drive_s[i] - self.drive_s[i - 1]) * t

    def distance_at_drive_s(self, drive_s: float) -> float:
        """Inverse of :meth:`drive_s_at`: how far the truck has gone after ``drive_s`` of driving."""
        times = self.drive_s
        if drive_s <= 0:
            return 0.0
        if drive_s >= times[-1]:
            return self.cum_m[-1]
        i = bisect_left(times, drive_s)
        span = times[i] - times[i - 1]
        t = 0.0 if span == 0 else (drive_s - times[i - 1]) / span
        return self.cum_m[i - 1] + (self.cum_m[i] - self.cum_m[i - 1]) * t
