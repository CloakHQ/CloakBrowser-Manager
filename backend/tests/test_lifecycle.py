"""Lifecycle state machine, event bus and the SSE endpoint.

The bug these tests pin down: the Manager tracked "launching" and "stopping"
internally but only ever published running/stopped, so a caller could not tell
a browser that was still starting from one that had never started.
"""

from __future__ import annotations

import asyncio
import json
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock

import pytest

from backend import lifecycle
from backend.browser_manager import BrowserManager
from backend.lifecycle import EventBus, state_event
from backend.runtime import RuntimeConfig

NATIVE_RUNTIME = RuntimeConfig(
    host_os="windows",
    runtime_mode="native",
    viewer_mode="native-window",
    data_dir=Path("C:/manager-data"),
)


def _profile(tmp_path: Path) -> dict:
    user_data_dir = tmp_path / "profile-1"
    user_data_dir.mkdir(parents=True, exist_ok=True)
    return {
        "id": "profile-1",
        "name": "Native",
        "user_data_dir": str(user_data_dir),
        "screen_width": 1920,
        "screen_height": 1080,
        "launch_args": [],
    }


def _drain(queue: asyncio.Queue) -> list[str]:
    states = []
    while not queue.empty():
        states.append(queue.get_nowait()["state"])
    return states


# ── state derivation ─────────────────────────────────────────────────────────


def test_state_is_derived_from_occupancy_not_a_stored_flag():
    manager = BrowserManager(NATIVE_RUNTIME)

    assert manager.current_state("p") == lifecycle.STOPPED
    manager._launching.add("p")
    assert manager.current_state("p") == lifecycle.STARTING
    manager._launching.discard("p")
    manager.running["p"] = MagicMock()
    assert manager.current_state("p") == lifecycle.RUNNING
    manager.running.pop("p")
    manager._stopping["p"] = 1
    assert manager.current_state("p") == lifecycle.STOPPING
    manager._stopping.pop("p")


def test_a_recorded_denial_surfaces_as_error_until_the_next_launch():
    manager = BrowserManager(NATIVE_RUNTIME)
    manager._last_errors["p"] = {"message": "out of seats", "reason": "seat_limit"}

    assert manager.current_state("p") == lifecycle.ERROR
    assert manager.get_status("p")["state"] == lifecycle.ERROR
    # The legacy two-value field stays truthful: no browser is serving.
    assert manager.get_status("p")["status"] == lifecycle.STOPPED


def test_get_status_reports_starting_and_stopping():
    manager = BrowserManager(NATIVE_RUNTIME)
    manager._launching.add("p")
    assert manager.get_status("p")["state"] == lifecycle.STARTING
    assert manager.get_status("p")["status"] == lifecycle.STOPPED
    manager._launching.discard("p")
    manager._stopping["p"] = 1
    assert manager.get_status("p")["state"] == lifecycle.STOPPING


# ── transitions ──────────────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_launch_announces_starting_before_the_handshake_and_running_after(
    monkeypatch, tmp_path: Path
):
    from backend import browser_manager as module

    context = MagicMock(pages=[])
    context.add_init_script = AsyncMock()
    manager = BrowserManager(NATIVE_RUNTIME)
    manager._wait_for_cdp = AsyncMock()
    monkeypatch.setattr(
        module, "launch_persistent_context_async", AsyncMock(return_value=context)
    )
    queue = manager.events.subscribe()

    running = await manager.launch(_profile(tmp_path))
    try:
        assert _drain(queue) == [lifecycle.STARTING, lifecycle.RUNNING]
    finally:
        for task in (running.screenshot_task, running.download_task):
            if task is not None:
                task.cancel()
        await asyncio.gather(
            *[t for t in (running.screenshot_task, running.download_task) if t], return_exceptions=True
        )


@pytest.mark.asyncio
async def test_stop_announces_stopping_then_stopped(monkeypatch, tmp_path: Path):
    from backend import browser_manager as module

    context = MagicMock(pages=[])
    context.add_init_script = AsyncMock()
    manager = BrowserManager(NATIVE_RUNTIME)
    manager._wait_for_cdp = AsyncMock()
    monkeypatch.setattr(
        module, "launch_persistent_context_async", AsyncMock(return_value=context)
    )
    running = await manager.launch(_profile(tmp_path))
    for task in (running.screenshot_task, running.download_task):
        if task is not None:
            task.cancel()
    await asyncio.gather(
        *[t for t in (running.screenshot_task, running.download_task) if t], return_exceptions=True
    )

    queue = manager.events.subscribe()
    await manager.stop("profile-1")

    assert _drain(queue) == [lifecycle.STOPPING, lifecycle.STOPPED]


def test_a_denied_close_settles_as_error_not_a_quiet_stop():
    """A crash/denial must not look like the user pressed Stop."""
    manager = BrowserManager(NATIVE_RUNTIME)
    queue = manager.events.subscribe()
    manager._last_errors["p"] = {"message": "bad key", "reason": "license"}

    manager._reserve_stopping("p")
    manager._release_stopping("p")

    assert _drain(queue) == [lifecycle.STOPPING, lifecycle.ERROR]


def test_nested_reservations_publish_one_stopping_and_one_terminal_state():
    manager = BrowserManager(NATIVE_RUNTIME)
    queue = manager.events.subscribe()

    manager._reserve_stopping("p")
    manager._reserve_stopping("p")
    manager._release_stopping("p")
    manager._release_stopping("p")

    assert _drain(queue) == [lifecycle.STOPPING, lifecycle.STOPPED]


# ── event bus ────────────────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_bus_fans_out_to_every_subscriber():
    bus = EventBus()
    first, second = bus.subscribe(), bus.subscribe()

    bus.publish(state_event("p", lifecycle.RUNNING))

    assert first.get_nowait()["state"] == lifecycle.RUNNING
    assert second.get_nowait()["state"] == lifecycle.RUNNING
    assert bus.subscriber_count == 2
    bus.unsubscribe(first)
    assert bus.subscriber_count == 1


@pytest.mark.asyncio
async def test_a_stalled_subscriber_loses_old_snapshots_not_the_newest():
    """A throttled tab must never grow an unbounded queue or block a launch."""
    bus = EventBus()
    queue = bus.subscribe()
    for index in range(lifecycle.QUEUE_MAXSIZE):
        queue.put_nowait({"state": f"stale-{index}"})

    bus.publish(state_event("p", lifecycle.RUNNING))

    assert queue.qsize() == lifecycle.QUEUE_MAXSIZE
    assert queue.get_nowait()["state"] == "stale-1"  # oldest evicted
    while queue.qsize() > 1:
        queue.get_nowait()
    assert queue.get_nowait()["state"] == lifecycle.RUNNING


# ── SSE endpoint ─────────────────────────────────────────────────────────────


def _first_data_frame(lines) -> dict:
    for line in lines:
        if line.startswith("data: "):
            return json.loads(line[len("data: "):])
    raise AssertionError("stream produced no data frame")


def test_events_endpoint_streams_a_snapshot_on_connect(app_client, sample_profile):
    from backend import main

    main.browser_mgr._launching.add(sample_profile["id"])
    try:
        with app_client.stream("GET", main.SSE_PATH) as response:
            assert response.status_code == 200
            assert response.headers["content-type"].startswith("text/event-stream")
            frame = _first_data_frame(response.iter_lines())
    finally:
        main.browser_mgr._launching.discard(sample_profile["id"])

    assert frame["type"] == "snapshot"
    assert frame["profiles"] == [{"id": sample_profile["id"], "state": lifecycle.STARTING}]


def test_sse_frame_is_single_line_json():
    """A frame containing a newline would split into two SSE fields."""
    frame = __import__("backend.main", fromlist=["_sse_frame"])._sse_frame(
        {"type": "profile", "id": "p", "state": lifecycle.RUNNING}
    )

    assert frame.endswith("\n\n")
    assert frame.count("\n") == 2
    assert json.loads(frame[len("data: "):])["state"] == lifecycle.RUNNING


# ── auth: the token may travel in the query string, but only here ────────────


def _scope(path: str, query: bytes = b"", cookie: str | None = None) -> dict:
    headers = [(b"cookie", cookie.encode())] if cookie else []
    return {"type": "http", "path": path, "query_string": query, "headers": headers}


def test_query_token_is_accepted_on_the_event_stream_only(monkeypatch):
    from backend import main

    monkeypatch.setattr(main, "AUTH_TOKEN", "s3cret")

    assert main._check_auth(_scope(main.SSE_PATH, b"token=s3cret"))
    # Same token elsewhere is refused: URLs leak into logs, history and Referer.
    assert not main._check_auth(_scope("/api/profiles", b"token=s3cret"))
    assert not main._check_auth(_scope(main.SSE_PATH, b"token=wrong"))
    # Cookie auth keeps working everywhere, including the stream.
    assert main._check_auth(
        _scope("/api/profiles", cookie=f"auth_token=s3cret")  # noqa: F541
    )
