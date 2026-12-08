"""Thin HTTP layer: validate input, call a service, map service errors to status codes."""

from rest_framework import status
from rest_framework.decorators import api_view, throttle_classes
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle

from .serializers import HeatmapRequestSerializer, PlanRequestSerializer
from .services import geocoding
from .services.heatmap import build_heatmap
from .services.planner import Place, PlanError, build_plan
from .services.providers import NoRouteFound, RoutingUnavailable
from .services.weather import WeatherUnavailable


class PlanThrottle(AnonRateThrottle):
    """Each plan spends routing and weather API quota, so cap it per client."""

    scope = "plan"


class HeatmapThrottle(AnonRateThrottle):
    """Separate budget, so the heatmap that follows every plan doesn't halve the plan limit."""

    scope = "heatmap"


def _error(message: str, code: int) -> Response:
    return Response({"detail": message}, status=code)


@api_view(["GET"])
def health(request):
    return Response({"ok": True})


@api_view(["GET"])
def geocode(request):
    try:
        return Response({"results": geocoding.search(request.query_params.get("q", ""))})
    except geocoding.GeocodingUnavailable as exc:
        return _error(str(exc), status.HTTP_502_BAD_GATEWAY)


@api_view(["POST"])
@throttle_classes([PlanThrottle])
def plan(request):
    s = PlanRequestSerializer(data=request.data)
    s.is_valid(raise_exception=True)
    d = s.validated_data
    try:
        result = build_plan(
            origin=Place(**d["origin"]),
            dest=Place(**d["destination"]),
            departure=d["departure"],
            load_lb=d["load_lb"],
            interval_miles=int(d["interval_miles"]),
            include_hos=d["include_hos"],
        )
    except PlanError as exc:
        return _error(str(exc), status.HTTP_400_BAD_REQUEST)
    except NoRouteFound as exc:
        return _error(str(exc), status.HTTP_404_NOT_FOUND)
    except (RoutingUnavailable, WeatherUnavailable) as exc:
        return _error(str(exc), status.HTTP_502_BAD_GATEWAY)
    return Response(result)


@api_view(["POST"])
@throttle_classes([HeatmapThrottle])
def heatmap(request):
    s = HeatmapRequestSerializer(data=request.data)
    s.is_valid(raise_exception=True)
    d = s.validated_data
    routes = [[(p[0], p[1]) for p in line] for line in d["routes"]]
    try:
        return Response(build_heatmap(routes, d["load_lb"], departure=d.get("departure")))
    except WeatherUnavailable as exc:
        return _error(str(exc), status.HTTP_502_BAD_GATEWAY)
