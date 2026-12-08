"""Hourly forecasts from Open-Meteo, cached per 0.1-degree cell and UTC day.

Why cells: checkpoints on three nearby routes, and the heatmap grid, often land within a few miles
of each other. Snapping to a 0.1-degree cell (about 7 miles north-south) lets them share one
forecast, which cuts API calls and makes repeat searches and the heatmap fast. Forecast models
are on a 3-13 km grid anyway, so this loses no real detail.

Units are requested from the API directly: wind in mph, rain and snowfall in inches. Open-Meteo's
hourly ``rain``, ``showers`` and ``snowfall`` are totals for the preceding hour, which is exactly in/hr.
``rain`` is only large-scale rain; convective rain (thunderstorms) comes separately as ``showers``,
so the rain we score is the sum of the two.
"""

from __future__ import annotations

import logging
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta

import requests
from django.conf import settings
from django.core.cache import cache

log = logging.getLogger(__name__)

CELL_DEG = 0.1
CHUNK = 50  # locations per request: keeps the URL short and well under the API's limits
WORKERS = 4
CACHE_TTL_S = 60 * 60  # forecasts refresh hourly, and every cached cell is one less call against the quota
HOURLY_VARS = "wind_speed_10m,wind_gusts_10m,rain,showers,snowfall"

Cell = tuple[float, float]  # (lat, lon) snapped to CELL_DEG


class WeatherUnavailable(Exception):
    pass


@dataclass(frozen=True)
class Sample:
    wind_mph: float
    gust_mph: float
    rain_in_hr: float
    snow_in_hr: float


def to_cell(lat: float, lon: float) -> Cell:
    return (round(round(lat / CELL_DEG) * CELL_DEG, 1), round(round(lon / CELL_DEG) * CELL_DEG, 1))


def _key(cell: Cell, day: date) -> str:
    return f"wx:v2:{cell[0]:.1f}:{cell[1]:.1f}:{day.isoformat()}"


def _nearest_hour(when: datetime) -> datetime:
    return (when + timedelta(minutes=30)).replace(minute=0, second=0, microsecond=0)


def _days(start: datetime, end: datetime) -> list[date]:
    """Every UTC day ``sample_at`` can read for a time in [start, end].

    It rounds to the nearest hour, so 23:30-23:59 reads 00:00 of the next day: round the end too.
    """
    d, last, out = start.date(), _nearest_hour(end).date(), []
    while d <= last:
        out.append(d)
        d += timedelta(days=1)
    return out


def _num(v: float | None) -> float:
    return 0.0 if v is None else float(v)


def _fetch_chunk(cells: list[Cell], first: date, last: date) -> dict[Cell, dict[date, list[Sample]]]:
    params = {
        "latitude": ",".join(f"{c[0]:.1f}" for c in cells),
        "longitude": ",".join(f"{c[1]:.1f}" for c in cells),
        "hourly": HOURLY_VARS,
        "wind_speed_unit": "mph",
        "precipitation_unit": "inch",
        "timezone": "UTC",
        "timeformat": "unixtime",
        "start_date": first.isoformat(),
        "end_date": last.isoformat(),
    }
    try:
        resp = requests.get(settings.OPEN_METEO_URL, params=params, timeout=20)
        if resp.status_code == 429:  # free tier: each location counts as a call, 600 a minute
            raise WeatherUnavailable("The weather service is rate limiting requests. Try again in a minute.")
        resp.raise_for_status()
        payload = resp.json()
    except (requests.RequestException, ValueError) as exc:
        raise WeatherUnavailable(f"Weather service error: {exc}") from exc

    # One location returns an object, several return a list.
    items = payload if isinstance(payload, list) else [payload]
    if len(items) != len(cells):
        raise WeatherUnavailable("Weather service returned an unexpected number of locations.")

    out: dict[Cell, dict[date, list[Sample]]] = {}
    for cell, item in zip(cells, items):
        h = item["hourly"]
        by_day: dict[date, list[Sample]] = {}
        for i, ts in enumerate(h["time"]):
            day = datetime.fromtimestamp(ts, UTC).date()
            by_day.setdefault(day, []).append(
                Sample(
                    wind_mph=_num(h["wind_speed_10m"][i]),
                    gust_mph=_num(h["wind_gusts_10m"][i]),
                    rain_in_hr=_num(h["rain"][i]) + _num(h["showers"][i]),
                    snow_in_hr=_num(h["snowfall"][i]),
                )
            )
        out[cell] = by_day
    return out


def get_forecasts(cells: set[Cell], start: datetime, end: datetime) -> dict[Cell, dict[date, list[Sample]]]:
    """Hourly samples (24 per UTC day) for every cell and every day ``sample_at`` can read in [start, end]."""
    days = _days(start, end)
    wanted = {(c, d): _key(c, d) for c in cells for d in days}
    cached = cache.get_many(list(wanted.values()))

    result: dict[Cell, dict[date, list[Sample]]] = {c: {} for c in cells}
    missing: set[Cell] = set()
    for (c, d), k in wanted.items():
        if k in cached:
            result[c][d] = cached[k]
        else:
            missing.add(c)

    if missing:
        ordered = sorted(missing)
        chunks = [ordered[i : i + CHUNK] for i in range(0, len(ordered), CHUNK)]
        with ThreadPoolExecutor(max_workers=WORKERS) as pool:
            fetched = list(pool.map(lambda ch: _fetch_chunk(ch, days[0], days[-1]), chunks))
        to_cache = {}
        for part in fetched:
            for c, by_day in part.items():
                for d, samples in by_day.items():
                    result[c][d] = samples
                    to_cache[_key(c, d)] = samples
        cache.set_many(to_cache, CACHE_TTL_S)
        log.info("weather: %d cells cached, %d fetched", len(cells) - len(missing), len(missing))

    return result


def sample_at(forecasts: dict[Cell, dict[date, list[Sample]]], cell: Cell, when: datetime) -> tuple[Sample, datetime]:
    """The forecast hour nearest to ``when`` (UTC) for ``cell``, and that hour's timestamp."""
    hour = _nearest_hour(when)
    samples = forecasts[cell].get(hour.date())
    if not samples or hour.hour >= len(samples):
        raise WeatherUnavailable(f"No forecast for {hour.isoformat()} (beyond the forecast range?).")
    return samples[hour.hour], hour
