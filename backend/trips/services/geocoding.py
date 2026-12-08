"""Place search for the origin/destination autocomplete.

TomTom Search when a key is set (same key as routing), otherwise Photon (OpenStreetMap, no key).
Results are limited to the US, Canada and Mexico, where the trucking use case lives.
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


def _photon(q: str) -> list[dict]:
    resp = requests.get(
        settings.PHOTON_URL,
        params={"q": q, "limit": 10, "lang": "en"},
        headers={"User-Agent": "weather-aware-truck-routing-demo"},
        timeout=8,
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


def search(q: str) -> list[dict]:
    q = q.strip()
    if len(q) < 2:
        return []
    key = f"geo:v1:{'tt' if settings.TOMTOM_API_KEY else 'ph'}:{q.lower()}"
    cached = cache.get(key)
    if cached is not None:
        return cached
    try:
        results = _tomtom(q) if settings.TOMTOM_API_KEY else _photon(q)
    except (requests.RequestException, ValueError, KeyError) as exc:
        raise GeocodingUnavailable(f"Place search failed: {exc}") from exc
    cache.set(key, results, CACHE_TTL_S)
    return results
