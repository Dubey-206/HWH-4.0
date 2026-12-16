"""Lifespan-managed background investigation queue with deduplication, cooldown, and retries."""

from __future__ import annotations

import asyncio
import logging
from typing import Optional

from app.config import settings
from app.debug.investigator import investigate_debug_group
from app.debug.store import (
    get_group_detail,
    is_group_eligible_for_auto_investigate,
    record_timeline_event,
    set_group_investigation_state,
)
from app.debug.stream import debug_broadcaster

logger = logging.getLogger(__name__)


class DebugInvestigationQueue:
    """Single-process bounded asyncio worker queue for automatic incident investigations.

    Limitation: uses an in-process asyncio.Queue paired with SQLite state flags.
    Multi-worker deployments should back this with an external broker/worker pool.
    """

    def __init__(self) -> None:
        self._queue: Optional[asyncio.Queue[tuple[str, str]]] = None
        self._worker_task: Optional[asyncio.Task[None]] = None
        self._pending_or_active: set[str] = set()
        self._lock: Optional[asyncio.Lock] = None

    def _ensure_primitives(self) -> None:
        if self._queue is None:
            self._queue = asyncio.Queue(maxsize=256)
        if self._lock is None:
            self._lock = asyncio.Lock()

    async def start(self) -> None:
        self._ensure_primitives()
        if self._worker_task is None or self._worker_task.done():
            self._worker_task = asyncio.create_task(self._run_loop(), name="debug-investigation-worker")

    async def stop(self) -> None:
        if self._worker_task is not None and not self._worker_task.done():
            self._worker_task.cancel()
            try:
                await self._worker_task
            except asyncio.CancelledError:
                pass
        self._worker_task = None
        self._pending_or_active.clear()
        self._queue = None
        self._lock = None

    def queue_depth(self) -> int:
        return self._queue.qsize() if self._queue is not None else 0

    async def enqueue(
        self,
        group_id: str,
        *,
        reason: str = "auto",
        force: bool = False,
    ) -> tuple[bool, str]:
        """Enqueue `group_id` if not already active/queued or blocked by cooldown."""
        if not settings.debug_auto_investigate_enabled and reason == "auto":
            return False, "auto_disabled"

        await self.start()
        assert self._queue is not None and self._lock is not None

        async with self._lock:
            if group_id in self._pending_or_active:
                return False, "already_in_flight"
            if not force:
                eligible, why = is_group_eligible_for_auto_investigate(group_id)
                if not eligible:
                    return False, why
            if self._queue.full():
                return False, "queue_full"

            self._pending_or_active.add(group_id)
            set_group_investigation_state(
                group_id,
                state="queued",
                error=None,
            )
            record_timeline_event(
                group_id,
                "investigation_queued",
                f"Queued for automatic investigation (trigger={reason}).",
            )
            await self._queue.put((group_id, reason))

        await debug_broadcaster.publish(
            "investigation_queued",
            {"group_id": group_id, "reason": reason},
        )
        detail = get_group_detail(group_id)
        if detail:
            await debug_broadcaster.publish("group_updated", detail.group.model_dump())
        return True, "queued"

    async def _process_one(self, group_id: str, reason: str) -> None:
        max_retries = settings.debug_investigate_max_retries
        last_exc: Optional[Exception] = None
        for attempt in range(max_retries + 1):
            try:
                set_group_investigation_state(
                    group_id,
                    state="running",
                    retries=attempt,
                    error=None,
                    resolution_stage="investigating",
                )
                await investigate_debug_group(group_id, force=True)
                last_exc = None
                break
            except Exception as exc:
                last_exc = exc
                logger.warning(
                    "Auto-investigation attempt %d failed for %s: %s",
                    attempt + 1,
                    group_id,
                    exc,
                )
                if attempt < max_retries:
                    await asyncio.sleep(min(2.0 * (attempt + 1), 5.0))

        if last_exc is not None:
            err_msg = f"Investigation failed after {max_retries + 1} attempt(s): {last_exc}"[:400]
            grp = set_group_investigation_state(
                group_id,
                state="failed",
                retries=max_retries,
                error=err_msg,
            )
            record_timeline_event(group_id, "investigation_failed", err_msg)
            await debug_broadcaster.publish(
                "investigation_failed",
                {"group_id": group_id, "error": err_msg},
            )
            if grp:
                await debug_broadcaster.publish("group_updated", grp.model_dump())
        else:
            detail = get_group_detail(group_id)
            if detail:
                await debug_broadcaster.publish("group_updated", detail.group.model_dump())

    async def _run_loop(self) -> None:
        assert self._queue is not None
        while True:
            group_id, reason = await self._queue.get()
            try:
                await self._process_one(group_id, reason)
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                logger.exception("Unhandled error in debug investigation worker for %s: %s", group_id, exc)
            finally:
                self._pending_or_active.discard(group_id)
                self._queue.task_done()

    async def wait_until_idle(self, timeout: float = 5.0) -> None:
        if self._queue is None:
            return
        await asyncio.wait_for(self._queue.join(), timeout=timeout)


debug_investigation_queue = DebugInvestigationQueue()
