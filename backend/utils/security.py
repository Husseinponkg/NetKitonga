import re
import time
import html
from collections import defaultdict, deque
from typing import Any
from cryptography.fernet import Fernet
import os

# ---------------------------------------------------------------------------
# Encryption (cryptography)
# ---------------------------------------------------------------------------

_FERNET_KEY = os.getenv("TENANT_ENCRYPTION_KEY")
if not _FERNET_KEY:
    _FERNET_KEY = Fernet.generate_key().decode()
    # Warning printed once; in production set TENANT_ENCRYPTION_KEY in .env
    print("[security] Generated ephemeral TENANT_ENCRYPTION_KEY. Set TENANT_ENCRYPTION_KEY in .env for persistence.")

fernet = Fernet(_FERNET_KEY.encode() if isinstance(_FERNET_KEY, str) else _FERNET_KEY)


def encrypt_value(value: Any) -> str | None:
    """Encrypt a sensitive string value using Fernet (symmetric encryption)."""
    if value is None or value == "":
        return value
    try:
        if not isinstance(value, str):
            value = str(value)
        return fernet.encrypt(value.encode("utf-8")).decode("utf-8")
    except Exception:
        return value


def decrypt_value(token: Any) -> str | None:
    """Decrypt a Fernet-encrypted string value. Handles plain text and non-string types gracefully."""
    if token is None or token == "":
        return None
    try:
        if isinstance(token, bytes):
            token = token.decode("utf-8")
        elif not isinstance(token, str):
            token = str(token)
        return fernet.decrypt(token.encode("utf-8")).decode("utf-8")
    except Exception:
        # If decryption fails, return the raw value as-is (might be plain text)
        try:
            if isinstance(token, bytes):
                return token.decode("utf-8", errors="replace")
            return str(token)
        except Exception:
            return None


# ---------------------------------------------------------------------------
# Rate Limiting (in-memory, sliding window)
# ---------------------------------------------------------------------------

class RateLimiter:
    """Simple in-memory sliding-window rate limiter keyed by identifier (e.g. IP)."""

    def __init__(self, max_requests: int = 5, window_seconds: int = 60):
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._windows: dict[str, deque[float]] = defaultdict(deque)

    def is_allowed(self, key: str) -> bool:
        now = time.time()
        window = self._windows[key]
        # Drop timestamps outside the window
        cutoff = now - self.window_seconds
        while window and window[0] < cutoff:
            window.popleft()
        if len(window) >= self.max_requests:
            return False
        window.append(now)
        return True

    def remaining(self, key: str) -> int:
        now = time.time()
        window = self._windows[key]
        cutoff = now - self.window_seconds
        while window and window[0] < cutoff:
            window.popleft()
        return max(0, self.max_requests - len(window))


# Tenant auth rate limiter: 5 attempts per 60 seconds per key
tenant_auth_limiter = RateLimiter(max_requests=5, window_seconds=60)


def check_rate_limit(key: str) -> None:
    """Raise HTTPException if the key has exceeded its rate limit."""
    from fastapi import HTTPException, status
    if not tenant_auth_limiter.is_allowed(key):
        remaining = tenant_auth_limiter.remaining(key)
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Too many requests. Try again in {tenant_auth_limiter.window_seconds}s.",
            headers={"Retry-After": str(tenant_auth_limiter.window_seconds)},
        )


# ---------------------------------------------------------------------------
# Input Validation & Sanitization (Injection Prevention)
# ---------------------------------------------------------------------------

HTML_TAG_RE = re.compile(r"<[^>]+>")
SCRIPT_RE = re.compile(r"<script.*?</script>", re.IGNORECASE | re.DOTALL)
SQL_KEYWORDS_RE = re.compile(
    r"\b(SELECT|INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|EXEC|UNION|--|;|'|\"|#|xp_|sp_)\b",
    re.IGNORECASE,
)


def sanitize_string(value: str) -> str:
    """Strip HTML tags, escape HTML entities, and neutralize SQL-injection patterns."""
    if not isinstance(value, str):
        return value
    # Remove script tags first
    cleaned = SCRIPT_RE.sub("", value)
    # Remove remaining HTML tags
    cleaned = HTML_TAG_RE.sub("", cleaned)
    # Escape HTML entities
    cleaned = html.escape(cleaned, quote=True)
    # Neutralize common SQL-injection keywords/characters
    cleaned = SQL_KEYWORDS_RE.sub("", cleaned)
    return cleaned.strip()


def validate_email(email: str) -> str:
    """Basic email format validation."""
    from email_validator import validate_email as _ve, EmailNotValidError
    try:
        valid = _ve(email, check_deliverability=False)
        return valid.email
    except EmailNotValidError as exc:
        raise ValueError(f"Invalid email address: {exc}")


def validate_phone(phone: str) -> str:
    """Validate and normalize a phone number (digits and + only)."""
    if not phone:
        return ""
    cleaned = re.sub(r"[^\d+]", "", phone)
    if not cleaned:
        return ""
    # Must start with + or be all digits
    if cleaned.startswith("+"):
        if not re.match(r"^\+\d{7,15}$", cleaned):
            raise ValueError("Invalid phone number format.")
    else:
        if not re.match(r"^\d{7,15}$", cleaned):
            raise ValueError("Invalid phone number format.")
    return cleaned


def validate_password(password: str) -> str:
    """Enforce minimum password strength."""
    if len(password) < 8:
        raise ValueError("Password must be at least 8 characters.")
    if not re.search(r"[A-Z]", password):
        raise ValueError("Password must contain at least one uppercase letter.")
    if not re.search(r"[a-z]", password):
        raise ValueError("Password must contain at least one lowercase letter.")
    if not re.search(r"\d", password):
        raise ValueError("Password must contain at least one digit.")
    if not re.search(r"[!@#$%^&*()_+\-=\[\]{};':\"\\|,.<>\/?]", password):
        raise ValueError("Password must contain at least one special character.")
    return password


def validate_business_name(name: str) -> str:
    """Validate business/system name length and content."""
    if not name or not name.strip():
        raise ValueError("Name is required.")
    if len(name) < 2:
        raise ValueError("Name must be at least 2 characters.")
    if len(name) > 100:
        raise ValueError("Name must not exceed 100 characters.")
    return name.strip()
