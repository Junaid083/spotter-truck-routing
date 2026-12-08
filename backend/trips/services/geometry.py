"""Small geodesy helpers. Coordinates are (lon, lat) tuples, as in GeoJSON."""

from __future__ import annotations

import math
from bisect import bisect_left
from collections.abc import Sequence

EARTH_RADIUS_M = 6_371_008.8
METERS_PER_MILE = 1609.344

LonLat = tuple[float, float]


def haversine_m(a: LonLat, b: LonLat) -> float:
    lon1, lat1 = map(math.radians, a)
    lon2, lat2 = map(math.radians, b)
    dlat = lat2 - lat1
    dlon = lon2 - lon1
    h = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2) ** 2
    return 2 * EARTH_RADIUS_M * math.asin(min(1.0, math.sqrt(h)))


def cumulative_distances(coords: Sequence[LonLat]) -> list[float]:
    """Distance in meters from the first point to each point along the line."""
    out = [0.0]
    for prev, cur in zip(coords, coords[1:]):
        out.append(out[-1] + haversine_m(prev, cur))
    return out


def interpolate(a: LonLat, b: LonLat, t: float) -> LonLat:
    """Linear interpolation; fine at the few-hundred-meter segment lengths routing APIs return."""
    return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)


def point_at_distance(coords: Sequence[LonLat], cum: Sequence[float], distance_m: float) -> LonLat:
    """The point ``distance_m`` meters along the line (clamped to its ends)."""
    if distance_m <= 0:
        return coords[0]
    if distance_m >= cum[-1]:
        return coords[-1]
    i = bisect_left(cum, distance_m)
    seg = cum[i] - cum[i - 1]
    t = 0.0 if seg == 0 else (distance_m - cum[i - 1]) / seg
    return interpolate(coords[i - 1], coords[i], t)


def simplify(coords: Sequence[LonLat], tolerance_deg: float) -> list[LonLat]:
    """Douglas-Peucker in degree space, iterative so long routes can't hit the recursion limit."""
    n = len(coords)
    if n <= 2:
        return list(coords)
    keep = [False] * n
    keep[0] = keep[-1] = True
    stack = [(0, n - 1)]
    tol2 = tolerance_deg**2
    while stack:
        start, end = stack.pop()
        ax, ay = coords[start]
        bx, by = coords[end]
        dx, dy = bx - ax, by - ay
        seg2 = dx * dx + dy * dy
        best_i, best_d2 = -1, tol2
        for i in range(start + 1, end):
            px, py = coords[i]
            if seg2 == 0:
                d2 = (px - ax) ** 2 + (py - ay) ** 2
            else:
                t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / seg2))
                d2 = (px - ax - t * dx) ** 2 + (py - ay - t * dy) ** 2
            if d2 > best_d2:
                best_i, best_d2 = i, d2
        if best_i != -1:
            keep[best_i] = True
            stack.append((start, best_i))
            stack.append((best_i, end))
    return [c for c, k in zip(coords, keep) if k]


def offset_point(origin: LonLat, dest: LonLat, along: float, perpendicular_m: float) -> LonLat:
    """A point ``along`` (0..1) of the way from origin to dest, pushed sideways by ``perpendicular_m``.

    Used to build via-points that force the router onto a genuinely different corridor.
    Positive offsets go left of the travel direction.
    """
    mid = interpolate(origin, dest, along)
    lat_rad = math.radians(mid[1])
    # Work in a local east/north frame in meters.
    east = (dest[0] - origin[0]) * math.cos(lat_rad)
    north = dest[1] - origin[1]
    norm = math.hypot(east, north) or 1.0
    # Left-perpendicular unit vector.
    pe, pn = -north / norm, east / norm
    dlat = (pn * perpendicular_m) / EARTH_RADIUS_M
    dlon = (pe * perpendicular_m) / (EARTH_RADIUS_M * max(math.cos(lat_rad), 1e-6))
    return (mid[0] + math.degrees(dlon), mid[1] + math.degrees(dlat))
