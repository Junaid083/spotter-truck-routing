"""TomTom Routing API in truck mode (used when ``TOMTOM_API_KEY`` is set).

Truck mode respects truck restrictions and uses truck speeds, and ``vehicleWeight`` lets the
router avoid roads closed to heavy vehicles. Per-point times come from the guidance instructions,
which carry the cumulative travel time at known point indexes.
"""

from __future__ import annotations

from collections import Counter

import requests
from django.conf import settings

from ..geometry import LonLat
from ..route_model import RawRoute
from .base import NoRouteFound, RoutingUnavailable

LB_TO_KG = 0.45359237


class TomTomProvider:
    name = "tomtom"
    truck_aware = True

    def __init__(self, api_key: str) -> None:
        self.api_key = api_key

    def _request(self, points: list[LonLat], load_lb: float, alternatives: int) -> list[dict]:
        locs = ":".join(f"{lat:.6f},{lon:.6f}" for lon, lat in points)
        params = {
            "key": self.api_key,
            "travelMode": "truck",
            "vehicleCommercial": "true",
            "vehicleWeight": str(round(load_lb * LB_TO_KG)),
            "routeType": "fastest",
            "traffic": "false",
            "instructionsType": "coded",
            "maxAlternatives": str(alternatives),
        }
        url = f"{settings.TOMTOM_BASE_URL}/routing/1/calculateRoute/{locs}/json"
        try:
            resp = requests.get(url, params=params, timeout=25)
        except requests.RequestException as exc:
            raise RoutingUnavailable(f"Routing service error: {exc}") from exc
        if resp.status_code == 400:
            raise NoRouteFound("No truck route between these places.")
        try:
            resp.raise_for_status()
            data = resp.json()
        except (requests.RequestException, ValueError) as exc:
            raise RoutingUnavailable(f"Routing service error: {exc}") from exc
        if not data.get("routes"):
            raise NoRouteFound("No truck route between these places.")
        return data["routes"]

    @staticmethod
    def _to_route(r: dict, source: str) -> RawRoute:
        coords: list[LonLat] = []
        for leg in r["legs"]:
            coords += [(p["longitude"], p["latitude"]) for p in leg["points"]]
        total_s = float(r["summary"]["travelTimeInSeconds"])
        instructions = r.get("guidance", {}).get("instructions", [])

        # Known (point index -> cumulative seconds) anchors; interpolate by distance between them.
        anchors = {0: 0.0, len(coords) - 1: total_s}
        for ins in instructions:
            idx = ins.get("pointIndex")
            if idx is not None and 0 <= idx < len(coords):
                anchors[idx] = float(ins.get("travelTimeInSeconds", anchors.get(idx, 0.0)))
        route = RawRoute(coords=coords, drive_s=[0.0] * len(coords), source=source)
        keys = sorted(anchors)
        drive = route.drive_s
        for a, b in zip(keys, keys[1:]):
            ta, tb = anchors[a], max(anchors[b], anchors[a])
            da, db = route.cum_m[a], route.cum_m[b]
            for i in range(a, b + 1):
                frac = 0.0 if db == da else (route.cum_m[i] - da) / (db - da)
                drive[i] = ta + (tb - ta) * frac

        roads: Counter[str] = Counter()
        for ins in instructions:
            for num in ins.get("roadNumbers", []):
                roads[num] += 1
        route.name = ", ".join(n for n, _ in roads.most_common(3))
        return route

    def routes(self, origin: LonLat, dest: LonLat, load_lb: float) -> list[RawRoute]:
        raw = self._request([origin, dest], load_lb, alternatives=2)
        return [self._to_route(r, "primary" if i == 0 else "alternative") for i, r in enumerate(raw)]

    def route_via(self, origin: LonLat, via: LonLat, dest: LonLat, load_lb: float) -> RawRoute | None:
        try:
            raw = self._request([origin, via, dest], load_lb, alternatives=0)
        except NoRouteFound:
            return None
        return self._to_route(raw[0], "via-point")
