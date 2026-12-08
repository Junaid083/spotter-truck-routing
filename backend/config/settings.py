"""Django settings. Everything environment-specific comes from env vars (see .env.example)."""

import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent


def env(name: str, default: str = "") -> str:
    # Set-but-empty counts as unset: `.env` files and dashboards leave blank placeholders, and an
    # empty value would otherwise beat the default (e.g. FRONTEND_DIST= serving the backend source at /).
    return os.environ.get(name) or default


def env_bool(name: str, default: bool = False) -> bool:
    return env(name, str(default)).lower() in {"1", "true", "yes"}


def env_list(name: str, default: str = "") -> list[str]:
    return [v.strip() for v in env(name, default).split(",") if v.strip()]


DEBUG = env_bool("DJANGO_DEBUG", False)
SECRET_KEY = env("DJANGO_SECRET_KEY", "dev-only-insecure-key" if DEBUG else "")
if not SECRET_KEY:
    raise RuntimeError("Set DJANGO_SECRET_KEY (or DJANGO_DEBUG=1 for local development).")

ALLOWED_HOSTS = env_list("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1")
CSRF_TRUSTED_ORIGINS = env_list("CSRF_TRUSTED_ORIGINS")

# Hostnames the hosting platform assigns, without the https:// scheme. Render: the service's public
# hostname (my-app.onrender.com). Vercel: the deployment, branch and production domains.
ON_VERCEL = env_bool("VERCEL")
PLATFORM_HOSTNAMES = [
    env("RENDER_EXTERNAL_HOSTNAME"),
    env("VERCEL_URL"),
    env("VERCEL_BRANCH_URL"),
    env("VERCEL_PROJECT_PRODUCTION_URL"),
]
for _host in dict.fromkeys(h for h in PLATFORM_HOSTNAMES if h):
    ALLOWED_HOSTS.append(_host)
    CSRF_TRUSTED_ORIGINS.append(f"https://{_host}")

# Reverse proxies in front of the app. Vercel's edge replaces X-Forwarded-For with the client IP alone,
# so there it defaults to 1.
NUM_PROXIES = env("NUM_PROXIES", "1" if ON_VERCEL else "")

# The app is stateless: no database, no sessions, no admin. Caching is the only storage.
INSTALLED_APPS = [
    "corsheaders",
    "rest_framework",
    "trips",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.middleware.gzip.GZipMiddleware",  # heatmap payloads compress ~8x
    "django.middleware.common.CommonMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"
DATABASES = {}

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": False,
        "OPTIONS": {},
    }
]

# Built React app, served by WhiteNoise from the same origin as the API.
FRONTEND_DIST = Path(env("FRONTEND_DIST") or BASE_DIR.parent / "frontend" / "dist")
STATIC_URL = "static/"
WHITENOISE_ROOT = FRONTEND_DIST if FRONTEND_DIST.exists() else None
WHITENOISE_INDEX_FILE = True
# Vite emits content-hashed filenames under assets/, so those can be cached forever.
# Everything else (index.html, favicon) keeps WhiteNoise's short default max-age.
WHITENOISE_IMMUTABLE_FILE_TEST = r"^/assets/"

CORS_ALLOWED_ORIGINS = env_list("CORS_ALLOWED_ORIGINS", "http://localhost:5173")

REDIS_URL = env("REDIS_URL")
if REDIS_URL:
    CACHES = {"default": {"BACKEND": "django.core.cache.backends.redis.RedisCache", "LOCATION": REDIS_URL}}
else:
    CACHES = {
        "default": {
            "BACKEND": "django.core.cache.backends.locmem.LocMemCache",
            "OPTIONS": {"MAX_ENTRIES": 50_000},
        }
    }

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [],
    "DEFAULT_PERMISSION_CLASSES": [],
    "UNAUTHENTICATED_USER": None,
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
    "DEFAULT_THROTTLE_RATES": {
        "plan": env("PLAN_RATE_LIMIT", "60/hour"),
        "heatmap": env("PLAN_RATE_LIMIT", "60/hour"),
    },
    # Behind a reverse proxy, throttle on the client address the proxy appended to X-Forwarded-For,
    # not on the whole header (which the client controls). Unset = no proxy (uses REMOTE_ADDR).
    "NUM_PROXIES": int(NUM_PROXIES) if NUM_PROXIES else None,
}

# Third-party APIs.
TOMTOM_API_KEY = env("TOMTOM_API_KEY")
TOMTOM_BASE_URL = "https://api.tomtom.com"
OSRM_URL = env("OSRM_URL", "https://router.project-osrm.org")
PHOTON_URL = env("PHOTON_URL", "https://photon.komoot.io/api/")
OPEN_METEO_GEOCODING_URL = env("OPEN_METEO_GEOCODING_URL", "https://geocoding-api.open-meteo.com/v1/search")
OPEN_METEO_URL = env("OPEN_METEO_URL", "https://api.open-meteo.com/v1/forecast")

USE_TZ = True
TIME_ZONE = "UTC"

SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
SECURE_CONTENT_TYPE_NOSNIFF = True

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "handlers": {"console": {"class": "logging.StreamHandler"}},
    "root": {"handlers": ["console"], "level": env("LOG_LEVEL", "INFO")},
}
