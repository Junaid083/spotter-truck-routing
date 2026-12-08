from __future__ import annotations

from typing import Protocol

from ..geometry import LonLat
from ..route_model import RawRoute


class RoutingUnavailable(Exception):
    pass


class NoRouteFound(Exception):
    pass


class RoutingProvider(Protocol):
    name: str
    truck_aware: bool

    def routes(self, origin: LonLat, dest: LonLat, load_lb: float) -> list[RawRoute]:
        """The router's own best route plus whatever alternatives it offers (best first)."""
        ...

    def route_via(self, origin: LonLat, via: LonLat, dest: LonLat, load_lb: float) -> RawRoute | None:
        """One route forced through ``via``; ``None`` if the router can't find one."""
        ...
