"""Settings for the test suite: debug key, in-memory cache, no TomTom key (tests mock providers)."""

import os

os.environ["DJANGO_DEBUG"] = "1"
os.environ.pop("REDIS_URL", None)
os.environ.pop("TOMTOM_API_KEY", None)

from .settings import *  # noqa: E402,F403

REST_FRAMEWORK = {**REST_FRAMEWORK, "DEFAULT_THROTTLE_RATES": {"plan": "10000/hour", "heatmap": "10000/hour"}}  # noqa: F405
