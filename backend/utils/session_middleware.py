import time
from typing import Any
from fastapi import Request
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import JSONResponse

# ---------------------------------------------------------------------------
# In-memory session store: session_key -> last_activity timestamp (float)
# Session keys are the raw Bearer token strings.
# ---------------------------------------------------------------------------
SESSION_TTL_SECONDS = 5 * 60  # 5 minutes of inactivity
_session_activity: dict[str, float] = {}


def _session_key(request: Request) -> str | None:
    """Extract session key from Authorization header (Bearer <token>)."""
    auth = request.headers.get("authorization", "")
    if not auth.startswith("Bearer "):
        return None
    token = auth[len("Bearer "):].strip()
    return token or None


def touch_session(session_key: str) -> None:
    """Record/update last_activity for a session."""
    _session_activity[session_key] = time.time()


def invalidate_session(session_key: str) -> None:
    """Remove a session from the store."""
    _session_activity.pop(session_key, None)


def is_session_expired(session_key: str) -> bool:
    """Check if a session has been inactive for more than TTL seconds.

    A session that has never been touched is treated as valid (it gets
    touched on its first authenticated request).
    """
    last = _session_activity.get(session_key)
    if last is None:
        return False  # New session; touch on first request
    return (time.time() - last) > SESSION_TTL_SECONDS


class SessionTimeoutMiddleware(BaseHTTPMiddleware):
    """
    Middleware that enforces session timeout based on inactivity.

    For authenticated requests (Authorization: Bearer <token>), checks whether
    the session has been inactive for more than SESSION_TTL_SECONDS (5 minutes).
    If expired, returns HTTP 401 JSON so the frontend can redirect to login.

    On valid authenticated requests, touches the session (updates last_activity).
    """

    async def dispatch(self, request: Request, call_next):
        # Paths that should bypass session timeout (login, public, docs)
        bypass_paths = {
            "/",
            "/auth/login",
            "/auth/register",
            "/admin/login",
            "/docs",
            "/openapi.json",
            "/favicon.ico",
        }

        path = request.url.path

        if path not in bypass_paths:
            session_key = _session_key(request)

            if session_key:
                if is_session_expired(session_key):
                    invalidate_session(session_key)
                    return JSONResponse(
                        status_code=401,
                        content={"detail": "Session expired due to inactivity. Please log in again."},
                        headers={"WWW-Authenticate": "Bearer"},
                    )
                # Touch session on valid authenticated request
                touch_session(session_key)

        response = await call_next(request)
        return response


def cleanup_expired_sessions() -> int:
    """Remove all expired sessions. Returns count of removed sessions."""
    now = time.time()
    expired = [
        key for key, last in _session_activity.items()
        if (now - last) > SESSION_TTL_SECONDS
    ]
    for key in expired:
        _session_activity.pop(key, None)
    return len(expired)


def get_session_count() -> int:
    """Return current number of active sessions."""
    return len(_session_activity)


def ensure_session_touched(session_key: str) -> None:
    """Mark a session as recently active (call after successful login)."""
    touch_session(session_key)
