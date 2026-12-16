"""Legacy keyless kernel detection (status reflects real browser usability)."""

from __future__ import annotations

import os
from pathlib import Path

from backend.browser_manager import BrowserManager, _find_legacy_binary
from backend.runtime import RuntimeConfig


def _fake_kernel(path: Path) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("#!/bin/sh\n")
    path.chmod(0o755)
    return path


def test_finds_legacy_kernel_in_cache_dir(tmp_path, monkeypatch):
    kernel = _fake_kernel(tmp_path / "chromium-145.0.7632.0-pro" / "chrome")
    monkeypatch.delenv("CLOAKBROWSER_BINARY_PATH", raising=False)
    monkeypatch.setenv("CLOAKBROWSER_CACHE_DIR", str(tmp_path))
    assert _find_legacy_binary() == ("145.0.7632.0", str(kernel))


def test_picks_newest_legacy_kernel(tmp_path, monkeypatch):
    _fake_kernel(tmp_path / "chromium-144.0.7000.0-pro" / "chrome")
    newer = _fake_kernel(tmp_path / "chromium-145.0.7632.0-pro" / "chrome")
    monkeypatch.delenv("CLOAKBROWSER_BINARY_PATH", raising=False)
    monkeypatch.setenv("CLOAKBROWSER_CACHE_DIR", str(tmp_path))
    assert _find_legacy_binary() == ("145.0.7632.0", str(newer))


def test_override_wins_and_cache_miss_returns_none(tmp_path, monkeypatch):
    override = _fake_kernel(tmp_path / "my-chrome" / "chrome")
    monkeypatch.setenv("CLOAKBROWSER_CACHE_DIR", str(tmp_path / "empty"))
    monkeypatch.setenv("CLOAKBROWSER_BINARY_PATH", str(override))
    assert _find_legacy_binary() == ("local", str(override))
    monkeypatch.delenv("CLOAKBROWSER_BINARY_PATH")
    assert _find_legacy_binary() is None


def test_status_reports_legacy_ready_without_key(tmp_path, monkeypatch):
    kernel = _fake_kernel(tmp_path / "chromium-145.0.7632.0-pro" / "chrome")
    monkeypatch.delenv("CLOAKBROWSER_BINARY_PATH", raising=False)
    monkeypatch.setenv("CLOAKBROWSER_CACHE_DIR", str(tmp_path))
    runtime = RuntimeConfig(host_os="linux", runtime_mode="docker", viewer_mode="vnc", data_dir=tmp_path)
    mgr = BrowserManager(runtime_config=runtime, license_key=None, release_channel="stable")
    mgr.resolve_binary_status()
    assert mgr.binary_ready is True
    assert mgr.license_tier == "legacy"
    assert mgr.binary_source == "local"
    assert mgr.binary_version == "145.0.7632.0"
    assert mgr.binary_path == str(kernel)


def test_status_reports_unavailable_without_key_or_kernel(tmp_path, monkeypatch):
    monkeypatch.delenv("CLOAKBROWSER_BINARY_PATH", raising=False)
    monkeypatch.setenv("CLOAKBROWSER_CACHE_DIR", str(tmp_path / "empty"))
    runtime = RuntimeConfig(host_os="linux", runtime_mode="docker", viewer_mode="vnc", data_dir=tmp_path)
    mgr = BrowserManager(runtime_config=runtime, license_key=None, release_channel="stable")
    mgr.resolve_binary_status()
    assert mgr.binary_ready is False
    assert mgr.license_tier == "none"
    assert mgr.binary_version is None
