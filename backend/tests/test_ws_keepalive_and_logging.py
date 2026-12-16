"""Regression tests for VNC stream stability tweaks.

* uvicorn WebSocket keepalive must be relaxed from its 20s/20s defaults so a
  busy KasmVNC stream is not cut mid-session.
* Rewriting pointer events grows every frame by 5 bytes; that per-frame size
  summary must not be logged at INFO or a real mouse floods the log.
"""

from __future__ import annotations

import logging
import pathlib
import struct

from backend import main as backend_main
import app_entry

ROOT = pathlib.Path(__file__).resolve().parents[2]


def test_websocket_keepalive_is_relaxed_in_embedded_server():
    assert app_entry.WS_PING_INTERVAL >= 60
    assert app_entry.WS_PING_TIMEOUT >= app_entry.WS_PING_INTERVAL


def test_websocket_keepalive_is_relaxed_in_docker_entrypoint():
    script = (ROOT / "entrypoint.sh").read_text(encoding="utf-8")
    assert f"--ws-ping-interval {app_entry.WS_PING_INTERVAL}" in script
    assert f"--ws-ping-timeout {app_entry.WS_PING_TIMEOUT}" in script


def test_pointer_event_rewrite_is_not_logged_at_info(caplog):
    # Standard 6-byte PointerEvent: type=5, mask=1, x=100, y=200
    frame = struct.pack(">BBHH", 5, 1, 100, 200)
    with caplog.at_level(logging.INFO, logger="cloakbrowser.manager"):
        out = backend_main._filter_rfb_client_messages(frame)
    assert len(out) == 11  # still rewritten and forwarded
    assert "RFB filter: input=" not in caplog.text
