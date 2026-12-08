"""Place search for the origin/destination autocomplete.

TomTom Search when a key is set (same key as routing). Without a key: Open-Meteo's place search
(towns and cities, fast), then Photon (OpenStreetMap, also finds addresses) if that finds nothing
or fails. Results are limited to the US, Canada and Mexico, where the trucking use case lives.
"""

from __future__ import annotations

import requests
from django.conf import settings
from django.core.cache import cache

COUNTRIES = {"US", "CA", "MX"}
CACHE_TTL_S = 24 * 3600


class GeocodingUnavailable(Exception):
    pass


def _tomtom(q: str) -> list[dict]:
    url = f"{settings.TOMTOM_BASE_URL}/search/2/search/{requests.utils.quote(q)}.json"
    params = {
        "key": settings.TOMTOM_API_KEY,
        "limit": 6,
        "countrySet": ",".join(sorted(COUNTRIES)),
        "typeahead": "true",
    }
    resp = requests.get(url, params=params, timeout=8)
    resp.raise_for_status()
    out = []
    for r in resp.json().get("results", []):
        addr = r.get("address", {})
        label = addr.get("freeformAddress") or r.get("poi", {}).get("name")
        if label:
            out.append({"label": label, "lat": r["position"]["lat"], "lon": r["position"]["lon"]})
    return out


def _open_meteo(q: str) -> list[dict]:
    # It matches on the place name only, so "Denver, CO" is searched as "Denver".
    name = q.split(",")[0].strip()
    resp = requests.get(
        settings.OPEN_METEO_GEOCODING_URL,
        params={"name": name, "count": 20, "language": "en", "format": "json"},
        timeout=5,
    )
    resp.raise_for_status()
    out, seen = [], set()
    for r in resp.json().get("results", []):
        if r.get("country_code") not in COUNTRIES:
            continue
        label = ", ".join(x for x in (r.get("name"), r.get("admin1"), r.get("country_code")) if x)
        if label in seen:
            continue
        seen.add(label)
        out.append({"label": label, "lat": r["latitude"], "lon": r["longitude"]})
    return out[:6]


def _photon(q: str) -> list[dict]:
    resp = requests.get(
        settings.PHOTON_URL,
        params={"q": q, "limit": 10, "lang": "en"},
        headers={"User-Agent": "weather-aware-truck-routing-demo"},
        timeout=5,
    )
    resp.raise_for_status()
    out, seen = [], set()
    for f in resp.json().get("features", []):
        p = f["properties"]
        if p.get("countrycode") not in COUNTRIES:
            continue
        parts = [
            p.get("name"),
            p.get("city") if p.get("city") != p.get("name") else None,
            p.get("state"),
            p.get("countrycode"),
        ]
        label = ", ".join(x for x in parts if x)
        if label in seen:
            continue
        seen.add(label)
        lon, lat = f["geometry"]["coordinates"]
        out.append({"label": label, "lat": lat, "lon": lon})
    return out[:6]


def _free(q: str) -> list[dict]:
    try:
        results = _open_meteo(q)
    except (requests.RequestException, ValueError, KeyError):
        results = []  # fall through to Photon, which raises if it is down too
    return results or _photon(q)


def search(q: str) -> list[dict]:
    q = q.strip()
    if len(q) < 2:
        return []
    key = f"geo:v2:{'tt' if settings.TOMTOM_API_KEY else 'free'}:{q.lower()}"
    cached = cache.get(key)
    if cached is not None:
        return cached
    try:
        results = _tomtom(q) if settings.TOMTOM_API_KEY else _free(q)
    except (requests.RequestException, ValueError, KeyError) as exc:
        raise GeocodingUnavailable("Place search is not responding. Try again in a moment.") from exc
    cache.set(key, results, CACHE_TTL_S)
    return results
