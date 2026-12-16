"""Profile lifecycle states and the in-process event bus behind SSE.

Why this module exists
----------------------
The Manager used to expose exactly two states: ``running`` / ``stopped``. A
launch takes seconds (binary fetch, Xvnc, CDP handshake) and a stop takes
seconds too (Chromium flushes the profile directory before exiting), so both
were invisible to the caller: reload the page mid-launch and it said
"stopped" and offered Launch again.

``BrowserManager`` always tracked the three occupancy states internally
(``_launching`` / ``running`` / ``_stopping``) — it just never told anyone.
This module is the missing vocabulary: five states the API can express, plus a
tiny pub/sub so the frontend can be pushed transitions instead of polling
``GET /api/profiles`` every three seconds.

The event payload is a state snapshot, never a delta, so a subscriber that
falls behind can safely drop intermediate messages and re-converge on the next
one. That property is what makes the bounded queues below correct.
"""

from __future__ import annotations

import asyncio
import logging
from typing import Any

logger = logging.getLogger("cloakbrowser.manager.lifecycle")

# Occupancy states, in the order a profile normally visits them.
STARTING = "starting"
RUNNING = "running"
STOPPING = "stopping"
STOPPED = "stopped"
# Terminal-but-not-clean: the browser died on a license denial or crashed and
# left a reason behind. Stays until the next launch clears it.
ERROR = "error"

STATES = frozenset({STARTING, RUNNING, STOPPING, STOPPED, ERROR})

# A subscriber that stops reading (asleep laptop, throttled tab, dead TCP
# connection that has not raised yet) must not grow an unbounded queue.
# Dropping the oldest snapshot is safe for the reason stated in the module
# docstring: the next one supersedes it.
QUEUE_MAXSIZE = 64


class EventBus:
    """Fan-out of lifecycle events to every connected SSE client.

    Single-threaded by design: ``publish`` is called from the event loop that
    owns the browsers, and ``asyncio.Queue.put_nowait`` is the only operation
    performed on a subscriber queue outside of that subscriber's own reader.
    """

    def __init__(self) -> None:
        self._subscribers: set[asyncio.Queue[dict[str, Any]]] = set()

    @property
    def subscriber_count(self) -> int:
        return len(self._subscribers)

    def subscribe(self) -> asyncio.Queue[dict[str, Any]]:
        queue: asyncio.Queue[dict[str, Any]] = asyncio.Queue(maxsize=QUEUE_MAXSIZE)
        self._subscribers.add(queue)
        return queue

    def unsubscribe(self, queue: asyncio.Queue[dict[str, Any]]) -> None:
        self._subscribers.discard(queue)

    def publish(self, event: dict[str, Any]) -> None:
        """Deliver one event to every subscriber, newest wins on a full queue."""
        for queue in list(self._subscribers):
            try:
                queue.put_nowait(event)
                continue
            except asyncio.QueueFull:
                pass
            # Full queue: the client is not keeping up. Evict the oldest
            # snapshot and retry once — a slow reader gets stale data, never a
            # stalled browser launch.
            try:
                queue.get_nowait()
                queue.put_nowait(event)
            except (asyncio.QueueEmpty, asyncio.QueueFull):  # pragma: no cover - race
                logger.debug("Dropped lifecycle event %s for a busy subscriber", event.get("type"))


def state_event(profile_id: str, state: str, **extra: Any) -> dict[str, Any]:
    """Build the canonical per-profile event payload."""
    event: dict[str, Any] = {"type": "profile", "id": profile_id, "state": state}
    event.update(extra)
    return event
