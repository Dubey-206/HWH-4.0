"""Persistent, read-only, project-scoped Local Developer Log Collector for RunbookDrift.

Security & reliability invariants:
- Explicitly scoped to a single developer-selected `--project-dir` and `--log-file`.
- Enforces path traversal, symlink, Windows junction/reparse-point, and sensitive-file exclusions.
- Process wrapping / arbitrary command execution is completely disabled in this version.
- Persists byte offset and file identity across restarts cleanly; handles log rotation/truncation.
- Applies bounded per-tick reads, transient file-access retries, and per-event idempotency keys.
- Performs local secret redaction before forwarding events to `/debug/ingest` via header token.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

import httpx

REPO_ROOT = Path(__file__).resolve().parents[1]
BACKEND_DIR = REPO_ROOT / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.debug.collector_guard import (  # noqa: E402
    ensure_process_wrap_disabled,
    validate_collector_target,
)
from app.debug.sanitizer import sanitize_two_stage  # noqa: E402

_LEVEL_RE = re.compile(r"\b(CRITICAL|FATAL|ERROR|WARN|WARNING|INFO|DEBUG)\b", re.IGNORECASE)
_PY_TRACE_START = "Traceback (most recent call last):"
_NODE_AT_RE = re.compile(r"^\s+at\s+")
_DEFAULT_STATE_FILE = Path.home() / ".runbookdrift" / "collector_state.json"
_MAX_CHUNK_BYTES = 65536


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _file_identity(path: Path) -> str:
    st = path.stat()
    # Combine device + inode (POSIX / Windows NTFS file index when non-zero)
    return f"{getattr(st, 'st_dev', 0)}:{getattr(st, 'st_ino', 0)}"


def _state_key(log_file: Path) -> str:
    return hashlib.sha256(str(log_file.resolve()).encode("utf-8")).hexdigest()[:24]


def load_collector_state(state_file: Path, log_file: Path) -> dict[str, Any]:
    """Load persisted offset & file identity safely; fall back to fresh state if corrupt."""
    if not state_file.exists():
        return {}
    try:
        data = json.loads(state_file.read_text(encoding="utf-8"))
        if isinstance(data, dict):
            entry = data.get(_state_key(log_file), {})
            return entry if isinstance(entry, dict) else {}
    except Exception:
        return {}
    return {}


def save_collector_state(
    state_file: Path,
    log_file: Path,
    *,
    offset: int,
    file_id: str,
) -> None:
    """Atomically persist collector byte offset & file identity outside monitored project secrets."""
    state_file.parent.mkdir(parents=True, exist_ok=True)
    existing: dict[str, Any] = {}
    if state_file.exists():
        try:
            loaded = json.loads(state_file.read_text(encoding="utf-8"))
            if isinstance(loaded, dict):
                existing = loaded
        except Exception:
            existing = {}

    existing[_state_key(log_file)] = {
        "offset": offset,
        "file_id": file_id,
        "updated_at": _utc_now_iso(),
    }
    tmp_path = state_file.with_suffix(".tmp")
    tmp_path.write_text(json.dumps(existing, indent=2), encoding="utf-8")
    tmp_path.replace(state_file)


def group_log_lines_into_events(
    lines: list[str],
    *,
    service: str,
    environment: str,
    application: str,
    project_id: Optional[str] = None,
    base_offset: int = 0,
    log_name: str = "app.log",
) -> list[dict[str, object]]:
    """Group multi-line Python/Node.js stack traces or JSON lines into structured, redacted event payloads."""
    blocks: list[str] = []
    current: list[str] = []

    def _flush() -> None:
        if current:
            blocks.append("\n".join(current))
            current.clear()

    in_py_trace = False
    for raw_line in lines:
        line = raw_line.rstrip("\r\n")
        if not line.strip():
            _flush()
            in_py_trace = False
            continue

        # Treat complete JSON log lines as independent structured events
        if line.lstrip().startswith("{") and line.rstrip().endswith("}"):
            _flush()
            in_py_trace = False
            blocks.append(line)
            continue

        if _PY_TRACE_START in line:
            _flush()
            in_py_trace = True
            current.append(line)
            continue

        if in_py_trace:
            current.append(line)
            if not line.startswith((" ", "\t")) and ":" in line:
                _flush()
                in_py_trace = False
            continue

        if current and (_NODE_AT_RE.match(line) or line.startswith((" ", "\t"))):
            current.append(line)
            continue

        _flush()
        current.append(line)

    _flush()

    events: list[dict[str, object]] = []
    for idx, block in enumerate(blocks):
        redacted = sanitize_two_stage(block).text
        first_line = redacted.splitlines()[0]
        lvl_match = _LEVEL_RE.search(first_line)
        level = lvl_match.group(1).upper() if lvl_match else "ERROR"
        if level == "WARNING":
            level = "WARN"

        idem_seed = f"{service}|{environment}|{log_name}|{base_offset}|{idx}|{first_line[:160]}"
        idempotency_key = hashlib.sha256(idem_seed.encode("utf-8")).hexdigest()[:32]

        payload: dict[str, object] = {
            "mode": "dev",
            "application": application,
            "service": service,
            "environment": environment,
            "level": level,
            "idempotency_key": idempotency_key,
            "raw_log": redacted,
        }
        if project_id:
            payload["project_id"] = project_id
        events.append(payload)
    return events


def collect_file_once(
    *,
    project_dir: Path,
    log_file: Path,
    service: str,
    environment: str,
    application: str,
    offset: int = 0,
    prev_file_id: Optional[str] = None,
    max_chunk_bytes: int = _MAX_CHUNK_BYTES,
    project_id: Optional[str] = None,
) -> tuple[list[dict[str, object]], int, str]:
    """Validate target boundaries and read bounded newly appended UTF-8 log lines.

    Handles truncation (`file_size < offset`) and file rotation (`prev_file_id` mismatch).
    Returns `(events, new_offset, current_file_id)`.
    """
    target = validate_collector_target(project_dir, log_file)
    cur_file_id = _file_identity(target.log_file)

    last_exc: Optional[Exception] = None
    chunk = b""
    start = 0
    for attempt in range(3):
        try:
            with target.log_file.open("rb") as fh:
                file_size = target.log_file.stat().st_size
                rotated = prev_file_id is not None and prev_file_id != cur_file_id and cur_file_id != "0:0"
                truncated = offset > file_size
                start = 0 if (rotated or truncated) else offset
                fh.seek(start)
                chunk = fh.read(max_chunk_bytes)
            last_exc = None
            break
        except (PermissionError, OSError) as exc:
            last_exc = exc
            time.sleep(0.15 * (attempt + 1))

    if last_exc is not None:
        raise last_exc

    if not chunk:
        return [], start, cur_file_id

    # Align read boundary to the last newline when reading a multi-chunk backlog so we don't split a line
    last_nl = chunk.rfind(b"\n")
    if len(chunk) == max_chunk_bytes and last_nl != -1:
        chunk = chunk[: last_nl + 1]

    new_offset = start + len(chunk)
    text = chunk.decode("utf-8", errors="replace")
    events = group_log_lines_into_events(
        text.splitlines(),
        service=service,
        environment=environment,
        application=application,
        project_id=project_id,
        base_offset=start,
        log_name=target.log_file.name,
    )
    return events, new_offset, cur_file_id


def post_events_batch(
    *,
    api_url: str,
    token: str,
    events: list[dict[str, object]],
    batch_size: int = 25,
) -> int:
    """Forward sanitized event batches to `/debug/ingest` with retry backoff and header auth."""
    if not events:
        return 0
    endpoint = api_url.rstrip("/") + "/debug/ingest"
    sent = 0
    with httpx.Client(timeout=15.0) as client:
        for i in range(0, len(events), batch_size):
            batch = events[i : i + batch_size]
            for attempt in range(3):
                try:
                    resp = client.post(
                        endpoint,
                        json={"events": batch},
                        headers={"X-Debug-Token": token},
                    )
                    resp.raise_for_status()
                    sent += len(batch)
                    break
                except httpx.HTTPError:
                    if attempt == 2:
                        raise
                    time.sleep(0.5 * (attempt + 1))
    return sent


def send_heartbeat(
    *,
    api_url: str,
    token: str,
    project_id: Optional[str],
    service: str,
    environment: str,
    status: str = "online",
    last_collected_at: Optional[str] = None,
    last_error: Optional[str] = None,
) -> None:
    """Best-effort collector health heartbeat to RunbookDrift backend."""
    endpoint = api_url.rstrip("/") + "/debug/collector/heartbeat"
    try:
        with httpx.Client(timeout=5.0) as client:
            client.post(
                endpoint,
                json={
                    "project_id": project_id,
                    "service": service,
                    "environment": environment,
                    "status": status,
                    "last_collected_at": last_collected_at or _utc_now_iso(),
                    "last_error": last_error[:450] if last_error else None,
                },
                headers={"X-Debug-Token": token},
            )
    except Exception:
        # Heartbeat should not crash the log collector loop
        pass


def main(argv: Optional[list[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="RunbookDrift Read-Only Local Log Collector")
    parser.add_argument("--project-dir", required=True, help="Explicit project root directory")
    parser.add_argument("--log-file", required=True, help="Relative log file path inside project-dir")
    parser.add_argument("--service", required=True, help="Logical service name (e.g. checkout-api)")
    parser.add_argument("--env", default="dev", help="Environment label (default: dev)")
    parser.add_argument("--app", default=None, help="Application name (defaults to service)")
    parser.add_argument("--project-id", default=None, help="Optional registered RunbookDrift project ID")
    parser.add_argument("--api-url", default="http://127.0.0.1:8000", help="RunbookDrift backend URL")
    parser.add_argument(
        "--token",
        default=os.environ.get("DEBUG_INGEST_TOKEN", ""),
        help="Debug ingest token (or set DEBUG_INGEST_TOKEN env var)",
    )
    parser.add_argument(
        "--state-file",
        default=str(_DEFAULT_STATE_FILE),
        help="Path to persisted offset state JSON (default: ~/.runbookdrift/collector_state.json)",
    )
    parser.add_argument("--from-start", action="store_true", help="Read from byte 0 if no saved state exists")
    parser.add_argument("--once", action="store_true", help="Send available events once and exit")
    parser.add_argument("--poll-interval", type=float, default=1.0, help="Tail poll interval in seconds")
    parser.add_argument("--wrap-cmd", default=None, help="Disabled in this version")
    parser.add_argument("--allow-process-wrap", action="store_true", help="Disabled in this version")

    args = parser.parse_args(argv)
    ensure_process_wrap_disabled(args.wrap_cmd, allow_process_wrap=args.allow_process_wrap)

    if not args.token.strip():
        raise SystemExit("ERROR: Provide --token or set DEBUG_INGEST_TOKEN in environment.")

    project_path = Path(args.project_dir)
    log_path = Path(args.log_file)
    target = validate_collector_target(project_path, log_path)
    app_name = args.app or args.service
    token = args.token.strip()
    state_file = Path(args.state_file)

    saved = load_collector_state(state_file, target.log_file)
    cur_file_id = _file_identity(target.log_file)
    if saved and isinstance(saved.get("offset"), int):
        offset = int(saved["offset"])
        prev_file_id: Optional[str] = str(saved.get("file_id") or cur_file_id)
    else:
        offset = 0 if args.from_start else target.log_file.stat().st_size
        prev_file_id = cur_file_id

    print(
        f"[collector] Monitoring {target.log_file} (service={args.service}, env={args.env}, start_offset={offset})"
    )
    send_heartbeat(
        api_url=args.api_url,
        token=token,
        project_id=args.project_id,
        service=args.service,
        environment=args.env,
        status="online",
    )
    last_hb = time.monotonic()

    try:
        while True:
            try:
                events, next_offset, cur_file_id = collect_file_once(
                    project_dir=target.project_dir,
                    log_file=target.log_file,
                    service=args.service,
                    environment=args.env,
                    application=app_name,
                    offset=offset,
                    prev_file_id=prev_file_id,
                    project_id=args.project_id,
                )
                prev_file_id = cur_file_id
                if events:
                    sent = post_events_batch(api_url=args.api_url, token=token, events=events)
                    print(f"[collector] Sent {sent} sanitized event(s) for service={args.service}")
                if next_offset != offset or events:
                    offset = next_offset
                    save_collector_state(state_file, target.log_file, offset=offset, file_id=cur_file_id)
                if time.monotonic() - last_hb >= 10.0:
                    send_heartbeat(
                        api_url=args.api_url,
                        token=token,
                        project_id=args.project_id,
                        service=args.service,
                        environment=args.env,
                        status="online",
                    )
                    last_hb = time.monotonic()
            except KeyboardInterrupt:
                raise
            except Exception as exc:
                print(f"[collector] Transient error (retrying): {exc}", file=sys.stderr)
                send_heartbeat(
                    api_url=args.api_url,
                    token=token,
                    project_id=args.project_id,
                    service=args.service,
                    environment=args.env,
                    status="degraded",
                    last_error=str(exc),
                )
                last_hb = time.monotonic()

            if args.once:
                break
            time.sleep(max(0.25, args.poll_interval))
    except KeyboardInterrupt:
        print("\n[collector] Shutting down cleanly...")
    finally:
        if not args.once:
            send_heartbeat(
                api_url=args.api_url,
                token=token,
                project_id=args.project_id,
                service=args.service,
                environment=args.env,
                status="offline",
            )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
