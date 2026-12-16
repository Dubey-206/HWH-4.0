"""Normalize, classify, redact, and fingerprint Python, Node.js, JSON, and raw log events."""

from __future__ import annotations

import hashlib
import json
import re
import uuid
from datetime import datetime, timezone
from typing import Any, Optional

from app.debug.sanitizer import (
    PayloadValidationError,
    detect_prompt_injection_markers,
    sanitize_metadata,
    sanitize_two_stage,
)
from app.debug.schemas import (
    DebugIngestEvent,
    DebugLanguage,
    DebugSeverity,
    NormalizedDebugEvent,
)

# Python traceback patterns
_PY_TRACE_HEADER = "Traceback (most recent call last):"
_PY_FRAME_RE = re.compile(r'File "([^"]+)", line (\d+)(?:, in ([^\s]+))?')
_PY_EXC_LINE_RE = re.compile(
    r"^([A-Za-z_][A-Za-z0-9_.]*(?:Error|Exception|Warning|Interrupt|Exit))\s*:\s*(.+)$",
    re.MULTILINE,
)

# Node.js stack trace patterns
_NODE_EXC_LINE_RE = re.compile(
    r"^([A-Za-z_$][A-Za-z0-9_$.]*(?:Error|Exception))\s*:\s*(.+)$"
)
_NODE_FRAME_RE = re.compile(
    r"^\s*at\s+(?:[^\s(]+\s+\()?([^\s():]+(?::[^\s():]+)?):(\d+):(\d+)\)?\s*$",
    re.MULTILINE,
)

# Normalization patterns for stable grouping fingerprints
_UUID_RE = re.compile(r"\b[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\b")
_TRACE_KV_RE = re.compile(r"(?i)\b(?:trace|req|request|corr|correlation|span)(?:_id)?\s*[=:]\s*[A-Za-z0-9_.:-]+")
_HEX_RE = re.compile(r"\b0x[0-9a-fA-F]+\b")
_ISO_TS_RE = re.compile(r"\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?")
_NUM_RE = re.compile(r"\b\d+\b")


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _normalize_timestamp(raw_ts: Optional[str]) -> str:
    if not raw_ts:
        return utc_now_iso()
    cleaned = raw_ts.strip()
    try:
        dt = datetime.fromisoformat(cleaned.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")
    except ValueError:
        return utc_now_iso()


def _parse_python_stack(text: str) -> tuple[Optional[str], Optional[str], Optional[str], Optional[int]]:
    frames = _PY_FRAME_RE.findall(text)
    source_file: Optional[str] = None
    line_num: Optional[int] = None
    if frames:
        last_file, last_line, _ = frames[-1]
        source_file = last_file
        try:
            line_num = int(last_line)
        except ValueError:
            line_num = None

    exc_type: Optional[str] = None
    exc_msg: Optional[str] = None
    for line in reversed(text.splitlines()):
        stripped = line.strip()
        if not stripped:
            continue
        m = _PY_EXC_LINE_RE.match(stripped)
        if m:
            exc_type, exc_msg = m.group(1), m.group(2).strip()
            break
    return exc_type, exc_msg, source_file, line_num


def _parse_nodejs_stack(text: str) -> tuple[Optional[str], Optional[str], Optional[str], Optional[int]]:
    exc_type: Optional[str] = None
    exc_msg: Optional[str] = None
    source_file: Optional[str] = None
    line_num: Optional[int] = None

    for line in text.splitlines():
        stripped = line.strip()
        if not stripped:
            continue
        if exc_type is None:
            m = _NODE_EXC_LINE_RE.match(stripped)
            if m:
                exc_type, exc_msg = m.group(1), m.group(2).strip()
                continue
        if source_file is None:
            fm = _NODE_FRAME_RE.match(line)
            if fm:
                candidate_file = fm.group(1)
                if not candidate_file.startswith("node:"):
                    source_file = candidate_file
                    try:
                        line_num = int(fm.group(2))
                    except ValueError:
                        line_num = None
    return exc_type, exc_msg, source_file, line_num


def _detect_language(explicit: Optional[DebugLanguage], combined_text: str) -> DebugLanguage:
    if explicit:
        return explicit
    if _PY_TRACE_HEADER in combined_text or _PY_FRAME_RE.search(combined_text):
        return "python"
    if _NODE_FRAME_RE.search(combined_text):
        return "nodejs"
    return "generic"


def _classify_severity(log_level: str, error_type: str, message: str, stack_trace: str) -> DebugSeverity:
    lvl = log_level.upper().strip()
    combined = f"{error_type} {message} {stack_trace}".lower()

    if lvl in {"CRITICAL", "FATAL", "PANIC", "EMERGENCY"}:
        return "critical"
    if any(
        kw in combined
        for kw in (
            "out of memory",
            "oom",
            "connection slots are reserved",
            "deadlock",
            "database",
            "queuepool",
            "econnrefused",
            "segfault",
            "503",
            "500",
            "fatal",
        )
    ):
        return "critical" if lvl in {"ERROR", "ERR", "CRITICAL", "FATAL"} else "high"
    if lvl in {"ERROR", "ERR", "EXCEPTION"}:
        return "high"
    if lvl in {"WARN", "WARNING"}:
        return "medium"
    return "low"


def _canonical_message_for_fingerprint(message: str) -> str:
    s = _ISO_TS_RE.sub("<TS>", message)
    s = _UUID_RE.sub("<UUID>", s)
    s = _TRACE_KV_RE.sub("<TRACE>", s)
    s = _HEX_RE.sub("<HEX>", s)
    s = _NUM_RE.sub("<N>", s)
    s = " ".join(s.lower().split())
    return s[:180]


def compute_error_fingerprint(
    *,
    mode: str,
    service: str,
    environment: str,
    error_type: str,
    message: str,
    source_file: Optional[str],
    line_number: Optional[int],
) -> str:
    """Compute stable grouping fingerprint across repeated occurrences and environments."""
    canon_msg = _canonical_message_for_fingerprint(message)
    file_part = (source_file or "").replace("\\", "/").split("/")[-1].lower()
    line_part = str(line_number or "")
    # Group matching error signatures across environments so spread & severity changes are detected on one group.
    _ = environment
    raw = f"{mode}|{service.lower()}|{error_type.lower()}|{canon_msg}|{file_part}:{line_part}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:24]


def normalize_ingest_event(raw_event: DebugIngestEvent) -> NormalizedDebugEvent:
    """Validate, parse, sanitize (two-stage), classify, and fingerprint one log event."""
    raw_msg = (raw_event.message or "").strip()
    raw_log = (raw_event.raw_log or "").strip()
    raw_stack = (raw_event.stack_trace or "").strip()

    # Support structured JSON embedded in raw_log if caller sent a single raw JSON string
    parsed_json: dict[str, Any] = {}
    if raw_log.startswith("{") and raw_log.endswith("}"):
        try:
            candidate = json.loads(raw_log)
            if isinstance(candidate, dict):
                parsed_json = candidate
        except json.JSONDecodeError:
            parsed_json = {}

    msg_text = raw_msg or str(parsed_json.get("message") or parsed_json.get("msg") or "").strip()
    nested_err = parsed_json.get("error") or parsed_json.get("err")
    if not msg_text and isinstance(nested_err, dict):
        msg_text = str(nested_err.get("message") or "").strip()
    msg_text = msg_text or raw_log
    if not msg_text:
        raise PayloadValidationError("Event must provide either 'message' or 'raw_log'.")

    stack_text = (
        raw_stack
        or str(parsed_json.get("stack_trace") or parsed_json.get("traceback") or parsed_json.get("stack") or "").strip()
    )
    if not stack_text and isinstance(nested_err, dict):
        stack_text = str(nested_err.get("stack") or nested_err.get("stack_trace") or "").strip()
    if not stack_text and raw_log and raw_log != msg_text:
        stack_text = raw_log

    combined_for_parse = f"{msg_text}\n{stack_text}".strip()
    language = _detect_language(raw_event.language, combined_for_parse)

    parsed_exc_type: Optional[str] = None
    parsed_exc_msg: Optional[str] = None
    parsed_file: Optional[str] = None
    parsed_line: Optional[int] = None

    if language == "python":
        parsed_exc_type, parsed_exc_msg, parsed_file, parsed_line = _parse_python_stack(combined_for_parse)
    elif language == "nodejs":
        parsed_exc_type, parsed_exc_msg, parsed_file, parsed_line = _parse_nodejs_stack(combined_for_parse)
    else:
        py_try = _parse_python_stack(combined_for_parse)
        node_try = _parse_nodejs_stack(combined_for_parse)
        if py_try[0] or py_try[2]:
            language = "python"
            parsed_exc_type, parsed_exc_msg, parsed_file, parsed_line = py_try
        elif node_try[0] or node_try[2]:
            language = "nodejs"
            parsed_exc_type, parsed_exc_msg, parsed_file, parsed_line = node_try

    service_raw = str(parsed_json.get("service") or raw_event.service).strip() or "checkout-api"
    env_raw = str(parsed_json.get("environment") or parsed_json.get("env") or raw_event.environment).strip() or "dev"
    app_raw = str(parsed_json.get("application") or raw_event.application).strip() or service_raw
    level_raw = str(parsed_json.get("level") or raw_event.level).strip().upper() or "ERROR"

    exc_type_raw = (
        (raw_event.exception_type or "").strip()
        or str(parsed_json.get("exception_type") or (nested_err.get("name") if isinstance(nested_err, dict) else "") or "").strip()
        or parsed_exc_type
        or "ApplicationError"
    )
    source_file_raw = (raw_event.source_file or "").strip() or parsed_file
    line_num = raw_event.line_number or parsed_line

    # Two-stage secret redaction + control-char stripping on every untrusted string field
    msg_red = sanitize_two_stage(parsed_exc_msg or msg_text.splitlines()[0][:1000] if msg_text else msg_text)
    if parsed_exc_msg and msg_text and parsed_exc_msg not in msg_text:
        full_msg_red = sanitize_two_stage(f"{msg_text} ({parsed_exc_msg})")
    else:
        full_msg_red = sanitize_two_stage(msg_text)
    stack_red = sanitize_two_stage(stack_text)
    exc_red = sanitize_two_stage(exc_type_raw)
    file_red = sanitize_two_stage(source_file_raw or "")
    code_red = sanitize_two_stage(raw_event.code_context or "")
    clean_meta, meta_redactions = sanitize_metadata(raw_event.metadata)

    total_redactions = (
        full_msg_red.redaction_count
        + msg_red.redaction_count
        + stack_red.redaction_count
        + exc_red.redaction_count
        + file_red.redaction_count
        + code_red.redaction_count
        + meta_redactions
    )
    markers = sorted(
        set(
            detect_prompt_injection_markers(full_msg_red.text)
            + detect_prompt_injection_markers(stack_red.text)
            + detect_prompt_injection_markers(code_red.text)
        )
    )

    severity = _classify_severity(level_raw, exc_red.text, full_msg_red.text, stack_red.text)
    occurred_at = _normalize_timestamp(raw_event.timestamp or parsed_json.get("timestamp"))
    ingested_at = utc_now_iso()

    fingerprint = compute_error_fingerprint(
        mode=raw_event.mode,
        service=service_raw,
        environment=env_raw,
        error_type=exc_red.text,
        message=full_msg_red.text,
        source_file=file_red.text or None,
        line_number=line_num,
    )
    group_id = f"grp-{fingerprint[:12]}"

    trace_id_val = (
        raw_event.trace_id
        or raw_event.correlation_id
        or parsed_json.get("trace_id")
        or parsed_json.get("correlation_id")
    )
    req_id_val = raw_event.request_id or parsed_json.get("request_id")
    meta_merged = dict(clean_meta) if isinstance(clean_meta, dict) else {}
    if raw_event.project_id:
        meta_merged["project_id"] = raw_event.project_id
    idempotency_key = (raw_event.idempotency_key or parsed_json.get("idempotency_key") or "").strip() or None

    return NormalizedDebugEvent(
        event_id=f"evt-{uuid.uuid4().hex[:12]}",
        idempotency_key=idempotency_key,
        group_id=group_id,
        fingerprint=fingerprint,
        mode=raw_event.mode,
        application=app_raw[:80],
        service=service_raw[:80],
        environment=env_raw[:32],
        log_level=level_raw[:24],
        severity=severity,
        error_type=exc_red.text[:160],
        message=full_msg_red.text[:4000],
        stack_trace=stack_red.text[:16000],
        trace_id=trace_id_val,
        request_id=req_id_val,
        source_file=file_red.text[:512] if file_red.text else None,
        line_number=line_num,
        language=language,
        code_context=code_red.text[:8000] if code_red.text else None,
        redaction_count=total_redactions,
        injection_markers=markers,
        metadata=meta_merged,
        latency_ms=raw_event.latency_ms,
        occurred_at=occurred_at,
        ingested_at=ingested_at,
    )
