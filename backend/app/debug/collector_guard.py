"""Project-scoped filesystem boundary, symlink/junction protection, and read-only collector guards."""

from __future__ import annotations

import os
import stat
from dataclasses import dataclass
from pathlib import Path

from app.debug.sanitizer import ALLOWED_UPLOAD_EXTENSIONS, BLOCKED_UPLOAD_EXTENSIONS

BLOCKED_DIRECTORY_NAMES = frozenset(
    {
        ".git",
        ".ssh",
        ".aws",
        ".azure",
        ".gcp",
        ".gnupg",
        "node_modules",
        ".venv",
        "venv",
        "__pycache__",
    }
)

SENSITIVE_FILENAME_SUBSTRINGS = (
    ".env",
    "secret",
    "credential",
    "password",
    "passwd",
    "private_key",
    "id_rsa",
    "id_ed25519",
    ".npmrc",
    ".pypirc",
    ".netrc",
    "htpasswd",
)

SENSITIVE_EXTENSIONS = frozenset(
    BLOCKED_UPLOAD_EXTENSIONS | {".sqlite", ".sqlite3", ".db", ".db-wal", ".db-shm"}
)

ALLOWED_COLLECTOR_EXTENSIONS = frozenset(ALLOWED_UPLOAD_EXTENSIONS)


class CollectorSecurityError(ValueError):
    """Raised when a local collector target violates boundary, symlink, or safety rules."""


@dataclass(frozen=True)
class ValidatedCollectorTarget:
    project_dir: Path
    log_file: Path


def ensure_process_wrap_disabled(wrap_command: str | None = None, *, allow_process_wrap: bool = False) -> None:
    """Hard-disable arbitrary command / process wrapping in this initial version."""
    if wrap_command is not None or allow_process_wrap:
        raise CollectorSecurityError(
            "Process wrapping and arbitrary command execution are disabled in this version."
        )


def _is_reparse_or_symlink(path: Path) -> bool:
    """Detect POSIX symlinks as well as Windows symlinks and directory junctions."""
    if path.is_symlink():
        return True
    try:
        st = os.lstat(path)
    except OSError:
        return False
    attrs = getattr(st, "st_file_attributes", 0)
    reparse_flag = getattr(stat, "FILE_ATTRIBUTE_REPARSE_POINT", 0x400)
    return bool(attrs & reparse_flag)


def _assert_no_raw_traversal(raw_path: str | Path, label: str) -> None:
    text = str(raw_path).strip()
    if not text:
        raise CollectorSecurityError(f"{label} cannot be empty.")
    if "\x00" in text:
        raise CollectorSecurityError(f"{label} contains invalid null bytes.")
    if text.startswith("\\\\") or text.startswith("//"):
        raise CollectorSecurityError(f"{label} cannot reference UNC or network paths.")
    normalized_parts = text.replace("\\", "/").split("/")
    if ".." in normalized_parts:
        raise CollectorSecurityError(f"{label} must not contain '..' path traversal segments.")


def _assert_no_symlinks_in_chain(path: Path, label: str) -> None:
    """Verify no component in `path` is a symlink or Windows reparse point/junction."""
    abs_path = Path(os.path.abspath(str(path)))
    current = Path(abs_path.anchor) if abs_path.anchor else Path("/")
    for part in abs_path.parts:
        if part == abs_path.anchor:
            continue
        current = current / part
        if current.exists() and _is_reparse_or_symlink(current):
            raise CollectorSecurityError(
                f"{label} traverses a symlink or junction at '{current}', which is forbidden."
            )


def _assert_safe_relative_segments(rel_path: Path) -> None:
    for part in rel_path.parts:
        lower = part.lower()
        if lower in BLOCKED_DIRECTORY_NAMES:
            raise CollectorSecurityError(f"Access to excluded directory '{part}' is forbidden.")
        if any(sub in lower for sub in SENSITIVE_FILENAME_SUBSTRINGS):
            raise CollectorSecurityError(f"Access to sensitive path component '{part}' is forbidden.")

    leaf_lower = rel_path.name.lower()
    ext = rel_path.suffix.lower()
    if ext in SENSITIVE_EXTENSIONS:
        raise CollectorSecurityError(f"Sensitive or executable file extension '{ext}' is forbidden.")
    if ext not in ALLOWED_COLLECTOR_EXTENSIONS:
        raise CollectorSecurityError(
            f"Unsupported collector log extension '{ext or '(none)'}'. Allowed: {', '.join(sorted(ALLOWED_COLLECTOR_EXTENSIONS))}."
        )
    if leaf_lower.startswith(".env"):
        raise CollectorSecurityError(f"Environment file '{rel_path.name}' is excluded.")


def validate_collector_target(project_dir: str | Path, log_file: str | Path) -> ValidatedCollectorTarget:
    """Validate that `log_file` resides safely inside an explicitly selected `project_dir`.

    Enforces:
    - No raw '..' traversal, null bytes, or UNC paths.
    - No symlinks or Windows directory junctions anywhere along project_dir or log_file.
    - Strict resolved containment (`resolved_log.is_relative_to(resolved_project)`).
    - Exclusion of sensitive files/directories and non-text/binary targets.
    """
    _assert_no_raw_traversal(project_dir, "project_dir")
    _assert_no_raw_traversal(log_file, "log_file")

    raw_project = Path(project_dir)
    if not raw_project.is_absolute():
        raw_project = Path.cwd() / raw_project
    _assert_no_symlinks_in_chain(raw_project, "project_dir")

    try:
        resolved_project = raw_project.resolve(strict=True)
    except OSError as exc:
        raise CollectorSecurityError(f"Project directory does not exist: {project_dir}") from exc

    if not resolved_project.is_dir():
        raise CollectorSecurityError("project_dir must be an existing directory.")

    raw_log = Path(log_file)
    candidate_log = raw_log if raw_log.is_absolute() else (resolved_project / raw_log)
    _assert_no_symlinks_in_chain(candidate_log, "log_file")

    try:
        resolved_log = candidate_log.resolve(strict=True)
    except OSError as exc:
        raise CollectorSecurityError(f"Log file does not exist: {log_file}") from exc

    if not resolved_log.is_file():
        raise CollectorSecurityError("log_file must point to a regular file.")

    if not resolved_log.is_relative_to(resolved_project):
        raise CollectorSecurityError("log_file escapes the explicitly selected project_dir boundary.")

    rel_path = resolved_log.relative_to(resolved_project)
    _assert_safe_relative_segments(rel_path)

    # Read a small prefix in read-only mode to ensure it is not a binary file.
    with resolved_log.open("rb") as fh:
        sample = fh.read(4096)
    if b"\x00" in sample:
        raise CollectorSecurityError("Binary log files (null bytes detected) are rejected.")
    try:
        sample.decode("utf-8")
    except UnicodeDecodeError as exc:
        raise CollectorSecurityError("Collector log file must be valid UTF-8 text.") from exc

    return ValidatedCollectorTarget(project_dir=resolved_project, log_file=resolved_log)
