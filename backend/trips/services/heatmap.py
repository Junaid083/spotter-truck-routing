"""Weather grid along the trip corridor for the 0-48 hour slider.

The 48 hours start at the departure hour (or the current hour, if the trip has already left), kept
inside the forecast range the planner allows.

All 49 hourly frames are computed in one go and sent as flat arrays, so moving the slider in the
browser only swaps which frame is drawn: no request per slider step.

The grid is aligned to the weather cache's 0.1-degree cells, so it reuses forecasts that the
checkpoints already fetched.
"""

from __future__ import annotations

import math
from collections.abc import Sequence
from datetime import UTC, datetime, timedelta

from . import weather
from .geometry import LonLat, haversine_m, interpolate
from .planner import MAX_FORECAST_DAYS
from .risk import assess

HOURS = 49  # 0..48 inclusive
BUFFER_MILES = 40
# Open-Meteo's free tier counts every location as one call (600 a minute, 10,000 a day), and a plan's
# checkpoints add 60 or more of their own. 150 keeps three cold trips in a row under the minute limit.
MAX_POINTS = 150
SPACINGS_DEG = (0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.8, 1.0, 1.5, 2.0)


def _densify(line: Sequence[LonLat], step_deg: float) -> list[LonLat]:
    out = [line[0]]
    for a, b in zip(line, line[1:]):
        n = max(1, math.ceil(max(abs(b[0] - a[0]), abs(b[1] - a[1])) / step_deg))
        out += [interpolate(a, b, k / n) for k in range(1, n + 1)]
    return out


def corridor_grid(routes: Sequence[Sequence[LonLat]], spacing: float, buffer_m: float) -> list[LonLat]:
    """Grid points (multiples of ``spacing``) within ``buffer_m`` of any route."""
    cells: set[tuple[int, int]] = set()
    for line in routes:
        for lon, lat in _densify(line, spacing / 2):
            # Search radius in grid steps, widened in longitude toward the poles.
            r_lat = math.ceil(buffer_m / 111_320 / spacing)
            r_lon = math.ceil(buffer_m / (111_320 * max(math.cos(math.radians(lat)), 0.1)) / spacing)
            ci, cj = round(lon / spacing), round(lat / spacing)
            for i in range(ci - r_lon, ci + r_lon + 1):
                for j in range(cj - r_lat, cj + r_lat + 1):
                    if (i, j) in cells:
                        continue
                    if haversine_m((lon, lat), (i * spacing, j * spacing)) <= buffer_m:
                        cells.add((i, j))
    return sorted((round(i * spacing, 4), round(j * spacing, 4)) for i, j in cells)


def choose_grid(routes: Sequence[Sequence[LonLat]]) -> tuple[float, list[LonLat]]:
    """The finest spacing that keeps the grid under ``MAX_POINTS``."""
    buffer_m = BUFFER_MILES * 1609.344
    length_m = sum(haversine_m(a, b) for line in routes for a, b in zip(line, line[1:]))
    mid_lat = routes[0][len(routes[0]) // 2][1]
    for spacing in SPACINGS_DEG:
        # Cheap upper-bound estimate first, so long trips don't grid at 0.1 degrees just to reject it.
        cell_m2 = (spacing * 111_320) ** 2 * max(math.cos(math.radians(mid_lat)), 0.1)
        if spacing != SPACINGS_DEG[-1] and length_m * 2 * buffer_m / cell_m2 > 4 * MAX_POINTS:
            continue
        pts = corridor_grid(routes, spacing, buffer_m)
        if len(pts) <= MAX_POINTS:
            return spacing, pts
    return spacing, pts[:MAX_POINTS]


def window_start(now: datetime, departure: datetime | None = None) -> datetime:
    """Top of the hour of max(now, departure), moved earlier if needed so the last frame stays within
    the planner's forecast range (trips must end by now + MAX_FORECAST_DAYS, which Open-Meteo serves)."""
    start = max(now, departure) if departure else now
    latest = now + timedelta(days=MAX_FORECAST_DAYS, hours=-(HOURS - 1))
    return min(start, latest).astimezone(UTC).replace(minute=0, second=0, microsecond=0)


def build_heatmap(
    routes: Sequence[Sequence[LonLat]],
    load_lb: float,
    departure: datetime | None = None,
    now: datetime | None = None,
) -> dict:
    start = window_start(now or datetime.now(UTC), departure)
    end = start + timedelta(hours=HOURS - 1)
    spacing, points = choose_grid(routes)
    cells = [weather.to_cell(lat, lon) for lon, lat in points]
    forecasts = weather.get_forecasts(set(cells), start, end)

    risk: list[int] = []
    wind: list[int] = []
    rain: list[int] = []
    snow: list[int] = []
    for h in range(HOURS):
        t = start + timedelta(hours=h)
        for cell in cells:
            s, _ = weather.sample_at(forecasts, cell, t)
            risk.append(int(assess(s.wind_mph, s.rain_in_hr, s.snow_in_hr, load_lb).level))
            wind.append(round(s.wind_mph))
            rain.append(round(s.rain_in_hr * 100))  # hundredths of an inch per hour
            snow.append(round(s.snow_in_hr * 100))

    return {
        "start": start.isoformat().replace("+00:00", "Z"),
        "hours": HOURS,
        "spacing_deg": spacing,
        "count": len(points),
        # Flat arrays, frame-major: value for point p at hour h is at index h * count + p.
        "points": [v for lon, lat in points for v in (lon, lat)],
        "risk": risk,
        "wind_mph": wind,
        "rain_in_hr_x100": rain,
        "snow_in_hr_x100": snow,
    }
