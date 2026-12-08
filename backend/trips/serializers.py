from rest_framework import serializers

from .services.checkpoints import ALLOWED_INTERVALS_MILES

MAX_LOAD_LB = 80_000  # US federal gross weight limit without a permit
# Heatmap input comes back from /api/plan, but the endpoint is public, so bound the work it can cause:
# the corridor grid steps along each segment in degrees, so its cost grows with the route's length in
# degree space (sum of max(|dlon|, |dlat|) per segment), not in miles. Measured on OSRM routes after the
# planner's simplification, the longest North American trips (Cancun-Anchorage, Key West-Anchorage) are
# ~100 degrees and ~6,000 points; these caps leave about 2x (points: 3x) for detours and denser routers.
MAX_ROUTE_POINTS = 20_000
MAX_ROUTE_DEG = 200


class PlaceSerializer(serializers.Serializer):
    label = serializers.CharField(max_length=200)
    lat = serializers.FloatField(min_value=-90, max_value=90)
    lon = serializers.FloatField(min_value=-180, max_value=180)


class PlanRequestSerializer(serializers.Serializer):
    origin = PlaceSerializer()
    destination = PlaceSerializer()
    departure = serializers.DateTimeField(help_text="ISO 8601 with a timezone offset, e.g. 2026-12-07T08:00:00-07:00")
    load_lb = serializers.FloatField(min_value=0, max_value=MAX_LOAD_LB)
    interval_miles = serializers.ChoiceField(choices=ALLOWED_INTERVALS_MILES, default=25)
    include_hos = serializers.BooleanField(default=True)

    def validate(self, attrs):
        o, d = attrs["origin"], attrs["destination"]
        if abs(o["lat"] - d["lat"]) < 1e-3 and abs(o["lon"] - d["lon"]) < 1e-3:
            raise serializers.ValidationError("Origin and destination are the same place.")
        return attrs


class LonLatField(serializers.ListField):
    child = serializers.FloatField()

    def __init__(self, **kwargs):
        super().__init__(min_length=2, max_length=2, **kwargs)

    def to_internal_value(self, data):
        lon, lat = super().to_internal_value(data)
        if not (-180 <= lon <= 180 and -90 <= lat <= 90):
            raise serializers.ValidationError("Expected [lon, lat] with lon in [-180, 180] and lat in [-90, 90].")
        return [lon, lat]


class LineField(serializers.ListField):
    child = LonLatField()

    def to_internal_value(self, data):
        line = super().to_internal_value(data)
        span = sum(max(abs(b[0] - a[0]), abs(b[1] - a[1])) for a, b in zip(line, line[1:]))
        if span > MAX_ROUTE_DEG:
            raise serializers.ValidationError(f"Route is too long: over {MAX_ROUTE_DEG} degrees of travel.")
        return line


class HeatmapRequestSerializer(serializers.Serializer):
    routes = serializers.ListField(
        child=LineField(min_length=2, max_length=MAX_ROUTE_POINTS), min_length=1, max_length=3
    )
    load_lb = serializers.FloatField(min_value=0, max_value=MAX_LOAD_LB)
    departure = serializers.DateTimeField(
        required=False, help_text="The plan's departure: frames start at its hour. Defaults to now."
    )
