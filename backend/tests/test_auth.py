"""Tests for optional authentication middleware and endpoints."""

from __future__ import annotations

from unittest.mock import AsyncMock, MagicMock

import pytest
from starlette.testclient import TestClient


# ── Fixtures ─────────────────────────────────────────────────────────────────


@pytest.fixture()
def client_no_auth(tmp_db, monkeypatch):
    """TestClient with AUTH_TOKEN = None (auth disabled)."""
    from backend import main

    monkeypatch.setattr(main, "AUTH_TOKEN", None)
    monkeypatch.setattr(main.browser_mgr.vnc, "validate_available", MagicMock())
    monkeypatch.setattr(main.browser_mgr, "cleanup_stale", AsyncMock())
    monkeypatch.setattr(main.browser_mgr, "cleanup_all", AsyncMock())
    monkeypatch.setattr(main.browser_mgr.vnc, "cleanup_stale", AsyncMock())

    with TestClient(main.app) as client:
        yield client


@pytest.fixture()
def client_auth(tmp_db, monkeypatch):
    """TestClient with AUTH_TOKEN = 'test-secret' (auth enabled)."""
    from backend import main

    monkeypatch.setattr(main, "AUTH_TOKEN", "test-secret")
    monkeypatch.setattr(main.browser_mgr.vnc, "validate_available", MagicMock())
    monkeypatch.setattr(main.browser_mgr, "cleanup_stale", AsyncMock())
    monkeypatch.setattr(main.browser_mgr, "cleanup_all", AsyncMock())
    monkeypatch.setattr(main.browser_mgr.vnc, "cleanup_stale", AsyncMock())

    with TestClient(main.app) as client:
        yield client


# ── Group A: AUTH_TOKEN not set ──────────────────────────────────────────────


def test_no_auth_profiles_accessible(client_no_auth: TestClient):
    resp = client_no_auth.get("/api/profiles")
    assert resp.status_code == 200


def test_no_auth_status_shows_not_required(client_no_auth: TestClient):
    resp = client_no_auth.get("/api/auth/status")
    assert resp.status_code == 200
    data = resp.json()
    assert data["auth_required"] is False
    assert data["authenticated"] is False


def test_no_auth_login_noop(client_no_auth: TestClient):
    resp = client_no_auth.post("/api/auth/login", json={"token": "anything"})
    assert resp.status_code == 200
    assert resp.json()["ok"] is True


# ── Group B: AUTH_TOKEN set ──────────────────────────────────────────────────


def test_auth_no_token_401(client_auth: TestClient):
    resp = client_auth.get("/api/profiles")
    assert resp.status_code == 401


def test_auth_wrong_bearer_401(client_auth: TestClient):
    resp = client_auth.get(
        "/api/profiles", headers={"Authorization": "Bearer wrong-token"}
    )
    assert resp.status_code == 401


def test_auth_correct_bearer_200(client_auth: TestClient):
    resp = client_auth.get(
        "/api/profiles", headers={"Authorization": "Bearer test-secret"}
    )
    assert resp.status_code == 200


def test_auth_correct_cookie_200(client_auth: TestClient):
    client_auth.cookies.set("auth_token", "test-secret")
    resp = client_auth.get("/api/profiles")
    assert resp.status_code == 200


def test_auth_status_unauthenticated(client_auth: TestClient):
    resp = client_auth.get("/api/auth/status")
    assert resp.status_code == 200
    data = resp.json()
    assert data["auth_required"] is True
    assert data["authenticated"] is False


def test_auth_status_authenticated(client_auth: TestClient):
    client_auth.cookies.set("auth_token", "test-secret")
    resp = client_auth.get("/api/auth/status")
    assert resp.status_code == 200
    data = resp.json()
    assert data["auth_required"] is True
    assert data["authenticated"] is True


def test_login_correct_sets_cookie(client_auth: TestClient):
    resp = client_auth.post("/api/auth/login", json={"token": "test-secret"})
    assert resp.status_code == 200
    assert resp.json()["ok"] is True
    assert "auth_token" in resp.cookies


def test_login_wrong_token_401(client_auth: TestClient):
    resp = client_auth.post("/api/auth/login", json={"token": "wrong"})
    assert resp.status_code == 401


def test_logout_clears_cookie(client_auth: TestClient):
    # Login first
    client_auth.post("/api/auth/login", json={"token": "test-secret"})
    # Logout
    resp = client_auth.post("/api/auth/logout")
    assert resp.status_code == 200
    assert resp.json()["ok"] is True


def test_healthcheck_always_accessible(client_auth: TestClient):
    """GET /api/health must work without auth (Docker healthcheck)."""
    resp = client_auth.get("/api/health")
    assert resp.status_code == 200


def test_status_requires_auth(client_auth: TestClient):
    """GET /api/status must require auth (leaks profile count and version)."""
    resp = client_auth.get("/api/status")
    assert resp.status_code == 401
    resp = client_auth.get(
        "/api/status", headers={"Authorization": "Bearer test-secret"}
    )
    assert resp.status_code == 200


def test_auth_status_always_accessible(client_auth: TestClient):
    """GET /api/auth/status must work without auth (frontend bootstrap)."""
    resp = client_auth.get("/api/auth/status")
    assert resp.status_code == 200


# ── SPA route must not read files outside FRONTEND_DIR ───────────────────────


@pytest.fixture()
def spa_root(tmp_path, monkeypatch):
    """A fake FRONTEND_DIR plus a secret file next to it, outside the web root."""
    from backend import main

    root = tmp_path / "dist"
    (root / "assets").mkdir(parents=True)
    (root / "index.html").write_text("INDEX")
    (root / "assets" / "app.js").write_text("APP")
    secret = tmp_path / "secret.txt"
    secret.write_text("SECRET")
    monkeypatch.setattr(main, "FRONTEND_DIR", root)
    return root, secret


def test_spa_file_serves_real_file(spa_root):
    from backend import main

    root, _ = spa_root
    assert main._spa_file("assets/app.js") == (root / "assets" / "app.js").resolve()
    assert main._spa_file("").name == "index.html"
    assert main._spa_file("some/client/route").name == "index.html"


@pytest.mark.parametrize("path", ["../secret.txt", "assets/../../secret.txt", "..\\secret.txt"])
def test_spa_file_blocks_traversal(spa_root, path):
    from backend import main

    assert main._spa_file(path).name == "index.html"


def test_spa_file_blocks_absolute_path(spa_root):
    from backend import main

    _, secret = spa_root
    assert main._spa_file(str(secret)).name == "index.html"


def test_spa_file_blocks_symlink_out(spa_root):
    from backend import main

    root, secret = spa_root
    try:
        (root / "link.txt").symlink_to(secret)
    except OSError:
        pytest.skip("symlinks not permitted here")
    assert main._spa_file("link.txt").name == "index.html"


def test_spa_route_traversal_without_token(client_auth: TestClient, spa_root):
    """With AUTH_TOKEN set, a tokenless traversal request must not get the file.

    Encoded dots: the test client would normalize a literal `/../` away before sending.
    """
    from backend import main

    if not any(getattr(r, "path", "") == "/{full_path:path}" for r in main.app.routes):
        pytest.skip("frontend/dist not built, SPA route not registered")
    resp = client_auth.get("/%2e%2e/secret.txt")
    assert "SECRET" not in resp.text


# ── Host allowlist (DNS rebinding) ───────────────────────────────────────────


@pytest.mark.parametrize("host,expected", [
    ("evil.test:8080", 400),       # rebound attacker domain
    ("localhost:8080", 200),
    ("127.0.0.1:8080", 200),
])
def test_host_allowlist(client_no_auth: TestClient, host, expected):
    resp = client_no_auth.get(
        "/api/profiles", headers={"Host": host, "Origin": f"http://{host}"}
    )
    assert resp.status_code == expected


def test_host_allowlist_blocks_rebound_shutdown(client_no_auth: TestClient, monkeypatch):
    from backend import main

    shutdown = MagicMock()
    monkeypatch.setattr(main.os, "kill", shutdown)
    resp = client_no_auth.post(
        "/api/shutdown", headers={"Host": "evil.test:8080", "Origin": "http://evil.test:8080"}
    )
    assert resp.status_code == 400
    shutdown.assert_not_called()
