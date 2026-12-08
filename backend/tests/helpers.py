from datetime import date, datetime, timedelta

from trips.services import weather
from trips.services.geometry import METERS_PER_MILE
from trips.services.route_model import RawRoute


def line_route(start, end, mph=60.0, points=300, name="", source="primary") -> RawRoute:
    """A straight route from ``start`` to ``end`` (lon, lat) at constant speed."""
    coords = [
        (start[0] + (end[0] - start[0]) * i / (points - 1), start[1] + (end[1] - start[1]) * i / (points - 1))
        for i in range(points)
    ]
    r = RawRoute(coords=coords, drive_s=[0.0] * points, name=name, source=source)
    r.drive_s = [d / METERS_PER_MILE / mph * 3600 for d in r.cum_m]
    return r


class FakeProvider:
    name = "fake"
    truck_aware = True

    def __init__(self, routes, via=None):
        self._routes = routes
        self._via = via or []
        self.via_calls = 0

    def routes(self, origin, dest, load_lb):
        return list(self._routes)

    def route_via(self, origin, via, dest, load_lb):
        self.via_calls += 1
        return self._via.pop(0) if self._via else None


def fake_forecasts(sample_fn):
    """A drop-in for ``weather.get_forecasts`` driven by ``sample_fn(cell, hour_dt) -> Sample``."""

    def _get(cells, start, end):
        out = {}
        for c in cells:
            out[c] = {}
            for d in weather._days(start, end):  # the real day range, so its edge cases show up here too
                base = datetime(d.year, d.month, d.day, tzinfo=start.tzinfo)
                out[c][d] = [sample_fn(c, base + timedelta(hours=h)) for h in range(24)]
        return out

    return _get


CALM = weather.Sample(wind_mph=5, gust_mph=10, rain_in_hr=0, snow_in_hr=0)

__all__ = ["CALM", "FakeProvider", "date", "fake_forecasts", "line_route"]
