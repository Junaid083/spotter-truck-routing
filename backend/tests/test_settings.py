"""Deployment-related settings. Settings are read at import time, so each case imports them in a fresh process."""

import json
import os
import subprocess
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent


def _load_settings(**env: str) -> dict:
    script = (
        "import json; from config import settings as s; "
        "print(json.dumps({'hosts': s.ALLOWED_HOSTS, 'csrf': s.CSRF_TRUSTED_ORIGINS}))"
    )
    clean_env = {k: v for k, v in os.environ.items() if k not in {"RENDER_EXTERNAL_HOSTNAME", "DJANGO_ALLOWED_HOSTS"}}
    result = subprocess.run(
        [sys.executable, "-c", script],
        cwd=BACKEND_DIR,
        env={**clean_env, "DJANGO_DEBUG": "0", "DJANGO_SECRET_KEY": "test", **env},
        capture_output=True,
        text=True,
        check=True,
    )
    return json.loads(result.stdout)


def test_render_external_hostname_is_allowed():
    loaded = _load_settings(DJANGO_ALLOWED_HOSTS="example.com", RENDER_EXTERNAL_HOSTNAME="truck-routing.onrender.com")
    assert loaded["hosts"] == ["example.com", "truck-routing.onrender.com"]
    assert loaded["csrf"] == ["https://truck-routing.onrender.com"]


def test_hosts_unchanged_outside_render():
    loaded = _load_settings()
    assert loaded["hosts"] == ["localhost", "127.0.0.1"]
    assert loaded["csrf"] == []
