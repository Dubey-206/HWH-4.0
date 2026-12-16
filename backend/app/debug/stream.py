"""Async Server-Sent Events (SSE) broadcaster for authenticated Live Debug streaming."""

from __future__ import annotations

import asyncio
import json
import uuid
from typing import Any, AsyncIterator


class DebugEventBroadcaster:
    """In-memory pub/sub for live sanitized debug events and investigation updates."""

    def __init__(self) -> None:
        self._subscribers: set[asyncio.Queue[str]] = set()

    def subscriber_count(self) -> int:
        return len(self._subscribers)

    async def publish(self, event_type: str, payload: dict[str, Any]) -> None:
        if not self._subscribers:
            return
        msg_id = uuid.uuid4().hex[:12]
        frame = f"id: {msg_id}\nevent: {event_type}\ndata: {json.dumps(payload)}\n\n"
        stale: list[asyncio.Queue[str]] = []
        for q in list(self._subscribers):
            try:
                q.put_nowait(frame)
            except asyncio.QueueFull:
                stale.append(q)
        for q in stale:
            self._subscribers.discard(q)

    async def stream(self, *, heartbeat_seconds: float = 15.0) -> AsyncIterator[str]:
        queue: asyncio.Queue[str] = asyncio.Queue(maxsize=200)
        self._subscribers.add(queue)
        try:
            yield f"event: connected\ndata: {json.dumps({'status': 'connected'})}\n\n"
            while True:
                try:
                    frame = await asyncio.wait_for(queue.get(), timeout=heartbeat_seconds)
                    yield frame
                except asyncio.TimeoutError:
                    yield ": heartbeat\n\n"
        finally:
            self._subscribers.discard(queue)


debug_broadcaster = DebugEventBroadcaster()
