"""OSRM fallback router (no API key). Used when ``TOMTOM_API_KEY`` isn't set.

OSRM's public server only has a car profile, so segment times are capped at a truck-like
65 mph: a car estimate would make the truck reach later checkpoints too early and read the wrong
hour's forecast.
"""

from __future__ import annotations

from collections import Counter

import requests
from django.conf import settings

from ..geometry import METERS_PER_MILE, LonLat
from ..route_model import RawRoute
from .base import NoRouteFound, RoutingUnavailable

TRUCK_MAX_MPH = 65.0
_MAX_MPS = TRUCK_MAX_MPH * METERS_PER_MILE / 3600


def main_roads(legs: list[dict], top: int = 2) -> str:
    """The highways carrying the most miles, e.g. "I-80, I-25"."""
    miles: Counter[str] = Counter()
    for leg in legs:
        for step in leg.get("steps", []):
            ref = (step.get("ref") or "").split(";")[0].strip()
            if ref:
                miles[ref.replace("I ", "I-").replace("US ", "US-")] += step.get("distance", 0)
    return ", ".join(name for name, _ in miles.most_common(top))


class OsrmProvider:
    name = "osrm"
    truck_aware = False

    def _request(self, points: list[LonLat], alternatives: bool) -> list[dict]:
        coords = ";".join(f"{lon:.6f},{lat:.6f}" for lon, lat in points)
        params = {
            "overview": "full",
            "geometries": "geojson",
            "annotations": "duration,distance",
            "alternatives": "3" if alternatives else "false",
            "steps": "true",  # step refs give the route its highway names
        }
        try:
            resp = requests.get(f"{settings.OSRM_URL}/route/v1/driving/{coords}", params=params, timeout=20)
        except requests.RequestException as exc:
            raise RoutingUnavailable(f"Routing service error: {exc}") from exc
        if resp.status_code == 400:
            raise NoRouteFound("No drivable route between these places.")
        try:
            resp.raise_for_status()
            data = resp.json()
        except (requests.RequestException, ValueError) as exc:
            raise RoutingUnavailable(f"Routing service error: {exc}") from exc
        if data.get("code") != "Ok" or not data.get("routes"):
            raise NoRouteFound("No drivable route between these places.")
        return data["routes"]

    @staticmethod
    def _to_route(r: dict, source: str) -> RawRoute:
        coords = [tuple(c) for c in r["geometry"]["coordinates"]]
        durations: list[float] = []
        distances: list[float] = []
        for leg in r["legs"]:
            durations += leg["annotation"]["duration"]
            distances += leg["annotation"]["distance"]
        if len(durations) != len(coords) - 1:
            # Multi-leg geometries can repeat the join point; drop zero-length duplicates.
            dedup = [coords[0]]
            for c in coords[1:]:
                if c != dedup[-1]:
                    dedup.append(c)
            coords = dedup
        if len(durations) != len(coords) - 1:
            raise RoutingUnavailable("Routing service returned inconsistent timing data.")

        drive = [0.0]
        for dur, dist in zip(durations, distances):
            drive.append(drive[-1] + max(dur, dist / _MAX_MPS))

        return RawRoute(coords=coords, drive_s=drive, name=main_roads(r["legs"]), source=source)

    def routes(self, origin: LonLat, dest: LonLat, load_lb: float) -> list[RawRoute]:
        raw = self._request([origin, dest], alternatives=True)
        return [self._to_route(r, "primary" if i == 0 else "alternative") for i, r in enumerate(raw)]

    def route_via(self, origin: LonLat, via: LonLat, dest: LonLat, load_lb: float) -> RawRoute | None:
        try:
            raw = self._request([origin, via, dest], alternatives=False)
        except NoRouteFound:
            return None
        return self._to_route(raw[0], "via-point")
