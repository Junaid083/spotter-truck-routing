"""Place weather checkpoints along a route at a fixed mileage interval."""

from __future__ import annotations

from dataclasses import dataclass

from .geometry import METERS_PER_MILE, LonLat, point_at_distance
from .route_model import RawRoute

ALLOWED_INTERVALS_MILES = (10, 25, 50)


@dataclass(frozen=True)
class Checkpoint:
    index: int
    mile: float
    position: LonLat
    drive_s: float
    covered_miles: float  # the stretch of road this checkpoint's weather stands for


def place_checkpoints(route: RawRoute, interval_miles: float) -> list[Checkpoint]:
    """Checkpoints at mile 0, every ``interval_miles``, and the destination.

    Each checkpoint stands for the road halfway to its neighbours, so the covered miles add up to
    the route's length and a route's "Severe miles" are a true share of its distance.
    """
    if interval_miles <= 0:
        raise ValueError("interval_miles must be positive")
    total_mi = route.distance_m / METERS_PER_MILE
    miles: list[float] = []
    m = 0.0
    while m < total_mi - 1e-9:
        miles.append(m)
        m += interval_miles
    miles.append(total_mi)

    out: list[Checkpoint] = []
    for i, mile in enumerate(miles):
        start = mile if i == 0 else (miles[i - 1] + mile) / 2
        end = mile if i == len(miles) - 1 else (mile + miles[i + 1]) / 2
        dist_m = mile * METERS_PER_MILE
        out.append(
            Checkpoint(
                index=i,
                mile=mile,
                position=point_at_distance(route.coords, route.cum_m, dist_m),
                drive_s=route.drive_s_at(dist_m),
                covered_miles=end - start,
            )
        )
    return out
