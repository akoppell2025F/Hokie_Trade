"""Checks verification codes for Hokie Trade.

`email_verification.py` sends a code; this module remembers which code was
sent to which address and checks what the student types in.

Rules:
    * A code expires after `ttl_seconds` (default 10 minutes).
    * A student gets `max_attempts` tries (default 5). After that the code is
      thrown away and they must request a new one, so nobody can guess all
      1,000,000 codes.
    * A code works once. It is deleted after a correct entry.
    * Requesting a new code replaces the old one, but only after
      `resend_cooldown_seconds` (default 30 seconds). This keeps the endpoint
      from being used to spam a student's inbox, and it slows down anyone
      trying to get unlimited fresh guesses by asking for new codes.
    * Codes are compared with `secrets.compare_digest` (constant time).

Codes are kept in memory, which is fine for the prototype. When the app runs
on more than one server process, swap the dicts for a shared store such as
Redis or a database table; the public methods can stay the same.
"""

from __future__ import annotations

import math
import secrets
import time
from collections.abc import Callable
from dataclasses import dataclass

from email_verification import (
    SmtpConfig,
    generate_verification_code,
    normalize_vt_email,
    send_verification_email,
)

DEFAULT_TTL_SECONDS = 10 * 60
DEFAULT_MAX_ATTEMPTS = 5
DEFAULT_RESEND_COOLDOWN_SECONDS = 30


class ResendTooSoonError(RuntimeError):
    """Raised when a new code is requested too soon after the last one."""

    def __init__(self, retry_after: int) -> None:
        super().__init__(f"Wait {retry_after} seconds before requesting a new code.")
        self.retry_after = retry_after


@dataclass
class _PendingCode:
    code: str
    expires_at: float
    attempts_left: int


class VerificationStore:
    """Issues, stores and checks verification codes, one per email address."""

    def __init__(
        self,
        ttl_seconds: float = DEFAULT_TTL_SECONDS,
        max_attempts: int = DEFAULT_MAX_ATTEMPTS,
        resend_cooldown_seconds: float = DEFAULT_RESEND_COOLDOWN_SECONDS,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        if ttl_seconds <= 0:
            raise ValueError("ttl_seconds must be positive")
        if max_attempts < 1:
            raise ValueError("max_attempts must be at least 1")
        if resend_cooldown_seconds < 0:
            raise ValueError("resend_cooldown_seconds can't be negative")
        self._ttl = ttl_seconds
        self._max_attempts = max_attempts
        self._cooldown = resend_cooldown_seconds
        # Passing a fake clock lets tests check expiry without sleeping.
        self._clock = clock
        self._pending: dict[str, _PendingCode] = {}
        # When each address last got a code. Kept apart from _pending so the
        # cooldown still applies after a code is used up or locked out.
        self._last_issued: dict[str, float] = {}

    def issue(self, email: str) -> str:
        """Create and store a new code for `email`, replacing any old one.

        Raises:
            InvalidEmailError: the address is not a @vt.edu email.
            ResendTooSoonError: the last code was issued less than
                `resend_cooldown_seconds` ago.
        """
        email = normalize_vt_email(email)
        now = self._clock()

        last = self._last_issued.get(email)
        if last is not None:
            wait = last + self._cooldown - now
            if wait > 0:
                raise ResendTooSoonError(retry_after=math.ceil(wait))

        code = generate_verification_code()
        self._pending[email] = _PendingCode(
            code=code,
            expires_at=now + self._ttl,
            attempts_left=self._max_attempts,
        )
        self._last_issued[email] = now
        return code

    def send_code(self, email: str, config: SmtpConfig | None = None) -> None:
        """Issue a code for `email` and email it to the student.

        The code is not returned, so callers (like an API endpoint) can't
        leak it by accident. If sending fails, the code is removed and the
        cooldown is cleared, so the student can try again right away.

        Raises:
            InvalidEmailError: the address is not a @vt.edu email.
            ResendTooSoonError: a code was sent too recently.
            EmailSendError: SMTP settings are missing or the server rejected it.
        """
        email = normalize_vt_email(email)
        code = self.issue(email)
        try:
            send_verification_email(email, code=code, config=config)
        except Exception:
            self._pending.pop(email, None)
            self._last_issued.pop(email, None)
            raise

    def verify(self, email: str, code: str) -> bool:
        """Return True if `code` is the current, unexpired code for `email`.

        A correct code is used up. A wrong code uses up one attempt.
        Invalid emails simply return False.
        """
        try:
            email = normalize_vt_email(email)
        except ValueError:
            return False

        pending = self._pending.get(email)
        if pending is None:
            return False

        if self._clock() >= pending.expires_at:
            del self._pending[email]
            return False

        if secrets.compare_digest(pending.code, (code or "").strip()):
            del self._pending[email]
            return True

        pending.attempts_left -= 1
        if pending.attempts_left <= 0:
            del self._pending[email]
        return False

    def has_pending_code(self, email: str) -> bool:
        """True if `email` has a code that hasn't expired or been used up."""
        try:
            email = normalize_vt_email(email)
        except ValueError:
            return False
        pending = self._pending.get(email)
        return pending is not None and self._clock() < pending.expires_at
