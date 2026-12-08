"""Build a trip plan: three routes, weather-checked at the truck's arrival time, ranked and explained."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from . import hos, ranking, weather
from .alternatives import three_routes
from .checkpoints import place_checkpoints
from .geometry import METERS_PER_MILE, LonLat, point_at_distance, simplify
from .providers import get_provider
from .risk import Risk, assess

ROUTE_IDS = "ABC"
MAX_FORECAST_DAYS = 15  # Open-Meteo forecasts reach 16 days; keep a day of margin
TIMELINE_STEP_MILES = 5
GEOMETRY_TOLERANCE_DEG = 0.0004  # ~40 m: invisible at map zoom, cuts the payload ~10x


class PlanError(Exception):
    """A problem with the request itself (shown to the user as a 400)."""


@dataclass(frozen=True)
class Place:
    label: str
    lon: float
    lat: float

    @property
    def lonlat(self) -> LonLat:
        return (self.lon, self.lat)


def _iso(dt: datetime) -> str:
    return dt.astimezone(UTC).isoformat().replace("+00:00", "Z")


def _hours(seconds: float) -> float:
    """A duration in hours that is a whole number of minutes, matching the clock times from ``_at``."""
    return round(round(seconds / 60) / 60, 4)


def _at(departure: datetime, elapsed_s: float) -> str:
    """Clock time ``elapsed_s`` after departure, as the departure minute plus whole minutes.

    The UI shows minutes, so this keeps departure + displayed duration equal to the displayed time.
    """
    return _iso(departure.replace(second=0, microsecond=0) + timedelta(minutes=round(elapsed_s / 60)))


def build_plan(
    origin: Place,
    dest: Place,
    departure: datetime,
    load_lb: float,
    interval_miles: int,
    include_hos: bool = True,
    now: datetime | None = None,
) -> dict:
    now = now or datetime.now(UTC)
    departure = departure.astimezone(UTC)
    if departure < now - timedelta(hours=1):
        raise PlanError("Departure time is in the past.")
    if departure > now + timedelta(days=MAX_FORECAST_DAYS - 1):
        raise PlanError(f"Departure must be within {MAX_FORECAST_DAYS - 1} days: forecasts don't reach further.")

    provider = get_provider()
    raw_routes = three_routes(provider, origin.lonlat, dest.lonlat, load_lb)

    # 1. Checkpoints and clock-time ETAs per route.
    staged = []
    for rid, route in zip(ROUTE_IDS, raw_routes):
        stops = hos.stops_for(route.total_drive_s, include_hos)
        cps = place_checkpoints(route, interval_miles)
        etas = [departure + timedelta(seconds=hos.elapsed_s(cp.drive_s, stops)) for cp in cps]
        staged.append((rid, route, stops, cps, etas))

    last_eta = max(etas[-1] for *_, etas in staged)
    if last_eta > now + timedelta(days=MAX_FORECAST_DAYS):
        raise PlanError("The trip ends beyond the forecast range. Choose an earlier departure.")

    # 2. One batched, cached weather lookup for every checkpoint on every route.
    cells = {weather.to_cell(cp.position[1], cp.position[0]) for _, _, _, cps, _ in staged for cp in cps}
    forecasts = weather.get_forecasts(cells, departure, last_eta)

    # 3. Risk per checkpoint, rolled up per route.
    routes_out, scores = [], []
    for rid, route, stops, cps, etas in staged:
        miles_by_level = {level: 0.0 for level in Risk}
        weighted = 0.0
        checkpoints_out = []
        for cp, eta in zip(cps, etas):
            cell = weather.to_cell(cp.position[1], cp.position[0])
            sample, forecast_hour = weather.sample_at(forecasts, cell, eta)
            a = assess(sample.wind_mph, sample.rain_in_hr, sample.snow_in_hr, load_lb)
            miles_by_level[a.level] += cp.covered_miles
            weighted += int(a.level) * cp.covered_miles
            checkpoints_out.append(
                {
                    "index": cp.index,
                    "mile": round(cp.mile, 1),
                    "lon": round(cp.position[0], 5),
                    "lat": round(cp.position[1], 5),
                    "eta": _at(departure, (eta - departure).total_seconds()),
                    "forecast_hour": _iso(forecast_hour),
                    "covered_miles": round(cp.covered_miles, 2),
                    "weather": {
                        "wind_mph": round(sample.wind_mph, 1),
                        "gust_mph": round(sample.gust_mph, 1),
                        "rain_in_hr": round(sample.rain_in_hr, 3),
                        "snow_in_hr": round(sample.snow_in_hr, 3),
                    },
                    "risk": a.level.name,
                    "risk_score": int(a.level),
                    "factors": {"wind": a.wind.name, "rain": a.rain.name, "snow": a.snow.name},
                    "drivers": a.drivers,
                    "load_adjusted": a.load_adjusted,
                }
            )

        total_mi = route.distance_m / METERS_PER_MILE
        trip_s = hos.elapsed_s(route.total_drive_s, stops)
        score = ranking.RouteScore(rid, miles_by_level, weighted / total_mi if total_mi else 0.0, trip_s)
        scores.append(score)
        routes_out.append(
            {
                "id": rid,
                "name": route.name or f"Route {rid}",
                "source": route.source,
                "distance_miles": round(total_mi, 1),
                "drive_hours": _hours(route.total_drive_s),
                "trip_hours": _hours(trip_s),
                "departure": _iso(departure),
                "arrival": _at(departure, trip_s),
                "geometry": [
                    [round(lon, 5), round(lat, 5)] for lon, lat in simplify(route.coords, GEOMETRY_TOLERANCE_DEG)
                ],
                "checkpoints": checkpoints_out,
                "stops": [_stop_out(route, s, departure, stops) for s in stops],
                "timeline": _timeline(route, stops, departure),
                "summary": {
                    "miles_by_level": {lvl.name: round(m, 1) for lvl, m in miles_by_level.items()},
                    "avg_risk": round(score.avg_risk, 2),
                    "max_risk": max((c["risk"] for c in checkpoints_out), key=lambda n: Risk[n]),
                },
            }
        )

    # 4. Rank and explain.
    ranked = ranking.rank(scores)
    order = {s.route_id: i + 1 for i, s in enumerate(ranked)}
    for r in routes_out:
        r["rank"] = order[r["id"]]
    routes_out.sort(key=lambda r: r["rank"])

    best = ranked[0]
    fastest_s = min(s.trip_s for s in scores)
    comparisons = ranking.explain(ranked)
    return {
        "provider": {"name": provider.name, "truck_aware": provider.truck_aware},
        "request": {
            "origin": origin.__dict__,
            "destination": dest.__dict__,
            "departure": _iso(departure),
            "load_lb": load_lb,
            "interval_miles": interval_miles,
            "include_hos": include_hos,
        },
        "recommendation": {
            "route_id": best.route_id,
            "headline": _headline(best, fastest_s),
            "criteria": [{"key": c.key, "label": c.label, "unit": c.unit} for c in ranking.CRITERIA],
            "table": [{"route_id": s.route_id, **{c.key: c.value(s) for c in ranking.CRITERIA}} for s in ranked],
            "reasons": [
                (
                    {
                        "other_id": c.other_id,
                        "criterion": c.criterion,
                        "label": c.label,
                        "winner_value": c.winner_value,
                        "other_value": c.other_value,
                        "unit": c.unit,
                    }
                    if c
                    else {"other_id": other.route_id, "criterion": None}
                )
                for c, other in zip(comparisons, ranked[1:])
            ],
            "safe": best.no_travel_miles == 0,
        },
        "routes": routes_out,
        "warnings": _warnings(provider, routes_out, best),
    }


def _headline(best: ranking.RouteScore, fastest_s: float) -> str:
    extra_min = round((best.trip_s - fastest_s) / 60)
    timing = "the fastest option" if extra_min <= 0 else f"+{extra_min} min vs fastest"
    parts = []
    if best.no_travel_miles:
        parts.append(f"{best.no_travel_miles:.0f} No Travel mi")
    parts += [f"{best.severe_miles:.0f} Severe mi", f"{best.high_miles:.0f} High mi", timing]
    return f"Route {best.route_id} recommended: " + ", ".join(parts)


def _stop_out(route, stop: hos.Stop, departure: datetime, stops: list[hos.Stop]) -> dict:
    dist_m = route.distance_at_drive_s(stop.drive_s)
    lon, lat = point_at_distance(route.coords, route.cum_m, dist_m)
    start_s = hos.elapsed_s(stop.drive_s, stops)
    return {
        "kind": stop.kind,
        "mile": round(dist_m / METERS_PER_MILE, 1),
        "lon": round(lon, 5),
        "lat": round(lat, 5),
        "start": _at(departure, start_s),
        "end": _at(departure, start_s + stop.duration_s),
    }


def _timeline(route, stops: list[hos.Stop], departure: datetime) -> list[list[float]]:
    """``[mile, unix_seconds]`` knots so the map can place the truck at any slider time."""
    dep = departure.timestamp()
    total_mi = route.distance_m / METERS_PER_MILE
    knots: list[tuple[float, float]] = []
    m = 0.0
    while m < total_mi:
        drive = route.drive_s_at(m * METERS_PER_MILE)
        knots.append((m, dep + hos.elapsed_s(drive, stops)))
        m += TIMELINE_STEP_MILES
    for s in stops:  # parked: same mile at the start and end of the stop
        mile = route.distance_at_drive_s(s.drive_s) / METERS_PER_MILE
        start = dep + hos.elapsed_s(s.drive_s, stops)
        knots += [(mile, start), (mile, start + s.duration_s)]
    knots.append((total_mi, dep + hos.elapsed_s(route.total_drive_s, stops)))
    knots.sort(key=lambda k: (k[1], k[0]))
    return [[round(mi, 2), round(t)] for mi, t in knots]


def _warnings(provider, routes_out: list[dict], best: ranking.RouteScore) -> list[str]:
    out = []
    if not provider.truck_aware:
        out.append(
            "Using the OSRM car router (no TomTom key set): routes ignore truck restrictions, and "
            "speeds are capped at 65 mph to approximate a truck."
        )
    if len(routes_out) == 1:
        out.append("Only one route was found between these places, so there is nothing to compare it with.")
    elif len(routes_out) == 2:
        out.append("Only two different routes were found between these places, not the usual three.")
    if best.no_travel_miles:
        out.append(
            "Every route crosses No Travel conditions at this departure time. Consider leaving earlier or later."
        )
    return out
