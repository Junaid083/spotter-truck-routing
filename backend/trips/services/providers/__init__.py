from django.conf import settings

from .base import NoRouteFound, RoutingProvider, RoutingUnavailable
from .osrm import OsrmProvider
from .tomtom import TomTomProvider


def get_provider() -> RoutingProvider:
    if settings.TOMTOM_API_KEY:
        return TomTomProvider(settings.TOMTOM_API_KEY)
    return OsrmProvider()


__all__ = ["NoRouteFound", "RoutingProvider", "RoutingUnavailable", "get_provider"]
