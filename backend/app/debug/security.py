"""Authentication, HttpOnly session cookies, CSRF guards, and single-process rate limiting.

SECURITY NOTE:
`SlidingWindowRateLimiter` and `_revoked_session_jtis` use process-local
in-memory state and are suitable ONLY for single-process local development and
hackathon demonstration. Before any multi-worker or distributed deployment,
replace both with a shared store (for example, Redis).
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import re
import secrets
import time
from collections import defaultdict, deque
from dataclasses import dataclass
from typing import Deque, Optional
from urllib.parse import urlparse

from fastapi import HTTPException, Request, Response

from app.config import require_configured_debug_token, settings

DEBUG_SESSION_COOKIE_NAME = "rbd_debug_session"

FORBIDDEN_QUERY_TOKEN_PARAMS = frozenset(
    {
        "token",
        "auth",
        "auth_token",
        "api_key",
        "apikey",
        "access_token",
        "debug_token",
        "x_debug_token",
        "x-debug-token",
        "bearer",
    }
)

_SAFE_HTTP_METHODS = frozenset({"GET", "HEAD", "OPTIONS"})
_ALLOWED_LOCAL_ORIGIN_RE = re.compile(r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$", re.IGNORECASE)

# Single-process revocation registry mapping jti -> expires_at epoch seconds.
_revoked_session_jtis: dict[str, int] = {}


@dataclass(frozen=True)
class DebugPrincipal:
    auth_method: str
    client_ip: str
    token_fingerprint: str
    session_jti: Optional[str] = None


def _token_fingerprint(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()[:12]


def _extract_header_token(request: Request) -> Optional[str]:
    direct = request.headers.get("X-Debug-Token", "").strip()
    if direct:
        return direct
    auth_header = request.headers.get("Authorization", "").strip()
    if auth_header.lower().startswith("bearer "):
        candidate = auth_header[7:].strip()
        if candidate:
            return candidate
    return None


def reject_url_query_tokens(request: Request) -> None:
    """Reject any request carrying authentication tokens in URL query parameters."""
    for key in request.query_params.keys():
        if key.strip().lower() in FORBIDDEN_QUERY_TOKEN_PARAMS:
            raise HTTPException(
                status_code=400,
                detail="Authentication tokens must never be passed in URL query parameters. Use X-Debug-Token, Authorization header, or HttpOnly session cookie.",
            )


def _prune_revoked_jtis(now_ts: int) -> None:
    expired = [jti for jti, exp in _revoked_session_jtis.items() if exp < now_ts]
    for jti in expired:
        _revoked_session_jtis.pop(jti, None)


def clear_revoked_sessions_for_tests() -> None:
    _revoked_session_jtis.clear()


def create_debug_session_cookie_value(
    token: str,
    *,
    ttl_seconds: Optional[int] = None,
    now_ts: Optional[int] = None,
) -> str:
    """Mint an HMAC-SHA256 signed session cookie value bound to the active debug token and unique jti."""
    ttl = ttl_seconds if ttl_seconds is not None else settings.debug_session_ttl_seconds
    issued_at = int(now_ts if now_ts is not None else time.time())
    expires_at = issued_at + ttl
    jti = secrets.token_hex(12)
    payload = f"{issued_at}:{expires_at}:{jti}:{_token_fingerprint(token)}".encode("utf-8")
    payload_b64 = base64.urlsafe_b64encode(payload).decode("ascii").rstrip("=")
    sig = hmac.new(token.encode("utf-8"), payload_b64.encode("ascii"), hashlib.sha256).hexdigest()
    return f"{payload_b64}.{sig}"


def _parse_and_verify_cookie(
    cookie_value: str,
    token: str,
    *,
    now_ts: Optional[int] = None,
) -> Optional[tuple[int, int, str]]:
    if not cookie_value or "." not in cookie_value:
        return None
    payload_b64, provided_sig = cookie_value.split(".", 1)
    expected_sig = hmac.new(
        token.encode("utf-8"),
        payload_b64.encode("ascii"),
        hashlib.sha256,
    ).hexdigest()
    if not hmac.compare_digest(provided_sig, expected_sig):
        return None

    try:
        padded = payload_b64 + "=" * (-len(payload_b64) % 4)
        decoded = base64.urlsafe_b64decode(padded.encode("ascii")).decode("utf-8")
        issued_str, expires_str, jti, fp = decoded.split(":", 3)
        issued_at = int(issued_str)
        expires_at = int(expires_str)
    except Exception:
        return None

    current = int(now_ts if now_ts is not None else time.time())
    _prune_revoked_jtis(current)
    if current < issued_at or current > expires_at:
        return None
    if jti in _revoked_session_jtis:
        return None
    if not hmac.compare_digest(fp, _token_fingerprint(token)):
        return None
    return issued_at, expires_at, jti


def verify_debug_session_cookie_value(
    cookie_value: str,
    token: str,
    *,
    now_ts: Optional[int] = None,
) -> bool:
    """Verify HMAC-SHA256 signature, revocation status, fingerprint, and expiration."""
    return _parse_and_verify_cookie(cookie_value, token, now_ts=now_ts) is not None


def revoke_debug_session_cookie(cookie_value: str, token: str) -> None:
    """Invalidate a signed session cookie server-side until its expiration."""
    parsed = _parse_and_verify_cookie(cookie_value, token)
    if parsed is not None:
        _, expires_at, jti = parsed
        _revoked_session_jtis[jti] = expires_at


def set_debug_session_cookie(response: Response, request: Request, cookie_value: str) -> None:
    """Attach the signed session token as an HttpOnly SameSite=Lax cookie (Secure on HTTPS)."""
    is_https = request.url.scheme == "https"
    response.set_cookie(
        key=DEBUG_SESSION_COOKIE_NAME,
        value=cookie_value,
        max_age=settings.debug_session_ttl_seconds,
        httponly=True,
        samesite="lax",
        secure=is_https,
        path="/debug",
    )


def clear_debug_session_cookie(response: Response) -> None:
    response.delete_cookie(key=DEBUG_SESSION_COOKIE_NAME, path="/debug")


def _enforce_cookie_csrf(request: Request) -> None:
    """Enforce origin and non-simple-request CSRF checks for cookie-authenticated mutations."""
    if request.method.upper() in _SAFE_HTTP_METHODS:
        return

    origin = request.headers.get("Origin", "").strip()
    referer = request.headers.get("Referer", "").strip()
    host = request.headers.get("Host", "").strip().lower()

    source_origin = ""
    if origin:
        source_origin = origin
    elif referer:
        parsed_ref = urlparse(referer)
        if parsed_ref.scheme and parsed_ref.netloc:
            source_origin = f"{parsed_ref.scheme}://{parsed_ref.netloc}"

    if source_origin:
        parsed_src = urlparse(source_origin)
        src_netloc = parsed_src.netloc.lower()
        if not (_ALLOWED_LOCAL_ORIGIN_RE.match(source_origin) or (host and src_netloc == host)):
            raise HTTPException(
                status_code=403,
                detail="CSRF protection rejected untrusted request origin.",
            )

    # Reject simple cross-site HTML form posts unless explicit AJAX/JSON/header proof is present.
    content_type = request.headers.get("Content-Type", "").lower()
    has_csrf_header = request.headers.get("X-Requested-With", "").strip() == "RunbookDrift"
    is_json_or_multipart = content_type.startswith("application/json") or content_type.startswith(
        "multipart/form-data"
    )
    if not has_csrf_header and not is_json_or_multipart and not origin:
        raise HTTPException(
            status_code=403,
            detail="CSRF protection requires Origin, X-Requested-With, or JSON Content-Type for cookie-authenticated requests.",
        )
    if content_type.startswith("application/x-www-form-urlencoded") or content_type.startswith("text/plain"):
        if not has_csrf_header:
            raise HTTPException(
                status_code=403,
                detail="CSRF protection rejected simple form submission on cookie-authenticated endpoint.",
            )


class SlidingWindowRateLimiter:
    """Single-process sliding-window rate limiter (prototype only; use Redis in multi-worker)."""

    def __init__(self) -> None:
        self._buckets: dict[str, Deque[float]] = defaultdict(deque)

    def clear(self) -> None:
        self._buckets.clear()

    def check(self, key: str, *, limit: int, window_seconds: int) -> tuple[bool, int]:
        now = time.monotonic()
        cutoff = now - window_seconds
        bucket = self._buckets[key]
        while bucket and bucket[0] <= cutoff:
            bucket.popleft()
        if len(bucket) >= limit:
            retry_after = max(1, int(bucket[0] + window_seconds - now) + 1)
            return False, retry_after
        bucket.append(now)
        return True, 0


debug_rate_limiter = SlidingWindowRateLimiter()


def require_debug_auth(request: Request) -> DebugPrincipal:
    """FastAPI dependency enforcing token header or HttpOnly session cookie on every /debug route."""
    reject_url_query_tokens(request)

    expected_token = require_configured_debug_token()
    client_ip = request.client.host if request.client else "unknown"

    header_token = _extract_header_token(request)
    if header_token is not None:
        if hmac.compare_digest(header_token, expected_token):
            return DebugPrincipal(
                auth_method="header",
                client_ip=client_ip,
                token_fingerprint=_token_fingerprint(expected_token),
            )
        raise HTTPException(
            status_code=401,
            detail="Invalid debug authentication token.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    cookie_val = request.cookies.get(DEBUG_SESSION_COOKIE_NAME, "")
    parsed = _parse_and_verify_cookie(cookie_val, expected_token) if cookie_val else None
    if parsed is not None:
        _enforce_cookie_csrf(request)
        _, _, jti = parsed
        return DebugPrincipal(
            auth_method="cookie",
            client_ip=client_ip,
            token_fingerprint=_token_fingerprint(expected_token),
            session_jti=jti,
        )

    raise HTTPException(
        status_code=401,
        detail="Authentication required. Provide X-Debug-Token header, Bearer token, or authenticated session cookie.",
        headers={"WWW-Authenticate": "Bearer"},
    )


def require_debug_header_token(request: Request) -> DebugPrincipal:
    """Require an explicit header token (used when minting an HttpOnly session cookie)."""
    reject_url_query_tokens(request)
    expected_token = require_configured_debug_token()
    client_ip = request.client.host if request.client else "unknown"
    header_token = _extract_header_token(request)
    if not header_token or not hmac.compare_digest(header_token, expected_token):
        raise HTTPException(
            status_code=401,
            detail="Valid X-Debug-Token or Authorization Bearer header required to open a debug session.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return DebugPrincipal(
        auth_method="header",
        client_ip=client_ip,
        token_fingerprint=_token_fingerprint(expected_token),
    )


def enforce_debug_rate_limit(request: Request, scope: str = "debug") -> None:
    """Enforce single-process sliding-window rate limit per client IP and endpoint scope."""
    client_ip = request.client.host if request.client else "unknown"
    allowed, retry_after = debug_rate_limiter.check(
        f"{scope}:{client_ip}",
        limit=settings.debug_rate_limit_requests,
        window_seconds=settings.debug_rate_limit_window_seconds,
    )
    if not allowed:
        raise HTTPException(
            status_code=429,
            detail="Debug API rate limit exceeded. Try again shortly.",
            headers={"Retry-After": str(retry_after)},
        )
