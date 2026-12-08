from django.conf import settings
from django.http import FileResponse, Http404
from django.urls import include, path, re_path


def spa_index(request):
    """Client-side routes fall back to the React app's index.html (WhiteNoise serves the assets)."""
    index = settings.FRONTEND_DIST / "index.html"
    if not index.exists():
        raise Http404("Frontend not built. Run `npm run build` in frontend/ or use the Vite dev server.")
    return FileResponse(index.open("rb"), content_type="text/html")


urlpatterns = [
    path("api/", include("trips.urls")),
    # Not for /api or /assets: a missing API route or a stale hashed asset must be a real 404,
    # not index.html with a 200.
    re_path(r"^(?!api(?:/|$)|assets/).*$", spa_index),
]
