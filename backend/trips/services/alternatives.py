"""Always return three distinct route options.

Routers often return fewer than three alternatives (OSRM regularly returns one or two on
long-haul trips). When that happens we ask the router for routes forced through via-points pushed
sideways off the straight line, and keep the ones that are genuinely different and not absurdly
long. If even that can't produce three, we return what we have and say so.
"""

from __future__ import annotations

import logging
from concurrent.futures import ThreadPoolExecutor

from django.core.cache import cache

from .geometry import LonLat, haversine_m, offset_point
from .providers import RoutingProvider, RoutingUnavailable
from .route_model import RawRoute

log = logging.getLogger(__name__)

TARGET = 3
MAX_OVERLAP = 0.8  # share of a route's road that may coincide with an already-kept route
MAX_SLOWDOWN = 1.5  # a via-point route may take at most 50% longer than the fastest
# Via-points as (share of the way along, sideways push as a share of the straight-line distance).
# Surveyed on Denver-Salt Lake City, Chicago-Dallas and Cheyenne-Omaha: pushes near the thirds find
# the parallel corridors, and the fastest distinct candidate is usually a real highway alternative.
VIA_POINTS = ((0.33, 0.1), (0.33, -0.1), (0.67, 0.1), (0.67, -0.1), (0.5, 0.2), (0.5, -0.2))
ROUTE_CACHE_TTL_S = 6 * 3600
# A result that fell short because a via-point request failed may be a hiccup, not the road network:
# keep it only briefly so the next search soon retries for the missing alternatives.
DEGRADED_CACHE_TTL_S = 5 * 60
_OVERLAP_CELL_DEG = 0.02  # ~1.5 mile squares


def _cells(route: RawRoute) -> set[tuple[int, int]]:
    return {(round(lon / _OVERLAP_CELL_DEG), round(lat / _OVERLAP_CELL_DEG)) for lon, lat in route.coords}


def overlap(a: RawRoute, b: RawRoute) -> float:
    ca, cb = _cells(a), _cells(b)
    return len(ca & cb) / max(1, min(len(ca), len(cb)))


def _distinct(candidate: RawRoute, kept: list[RawRoute]) -> bool:
    return all(overlap(candidate, k) <= MAX_OVERLAP for k in kept)


_FAILED = object()  # marks a via-point request that errored, as opposed to one that found no route


def _via_or_none(provider: RoutingProvider, origin: LonLat, via: LonLat, dest: LonLat, load_lb: float):
    # The primary routes already succeeded: one failed detour should cost a candidate, not the whole plan.
    try:
        return provider.route_via(origin, via, dest, load_lb)
    except RoutingUnavailable as exc:
        log.warning("alternatives: via-point %s failed: %s", via, exc)
        return _FAILED


def three_routes(provider: RoutingProvider, origin: LonLat, dest: LonLat, load_lb: float) -> list[RawRoute]:
    key = f"routes:v2:{provider.name}:{origin[0]:.4f},{origin[1]:.4f}:{dest[0]:.4f},{dest[1]:.4f}:{round(load_lb, -3)}"
    cached = cache.get(key)
    if cached is not None:
        return cached

    found = provider.routes(origin, dest, load_lb)
    kept: list[RawRoute] = []
    for r in found:
        if _distinct(r, kept):
            kept.append(r)
        if len(kept) == TARGET:
            break

    degraded = False
    if len(kept) < TARGET:
        straight = haversine_m(origin, dest)
        vias = [offset_point(origin, dest, along, straight * side) for along, side in VIA_POINTS]
        with ThreadPoolExecutor(max_workers=len(vias)) as pool:
            candidates = list(pool.map(lambda v: _via_or_none(provider, origin, v, dest, load_lb), vias))
        degraded = any(c is _FAILED for c in candidates)
        candidates = [None if c is _FAILED else c for c in candidates]
        fastest = min(r.total_drive_s for r in kept)
        usable = [c for c in candidates if c is not None and c.total_drive_s <= fastest * MAX_SLOWDOWN]
        for c in sorted(usable, key=lambda r: r.total_drive_s):  # fastest distinct detours first
            if _distinct(c, kept):
                kept.append(c)
            if len(kept) == TARGET:
                break

    cache.set(key, kept, DEGRADED_CACHE_TTL_S if degraded and len(kept) < TARGET else ROUTE_CACHE_TTL_S)
    return kept
