"""Exception hierarchy for the meigu.io API.

All API failures raise a subclass of :class:`MeiguError` carrying the HTTP
status, the stable machine-readable ``code`` returned by the API
(e.g. ``PLAN_REQUIRED``), the human-readable message, and ``details``: the
structured ``error.details`` object the API sent with it, or ``None``
(e.g. ``{"covered": ["se", "nl", "dk", "uk"]}`` on an EU ``COUNTRY_NOT_COVERED``).
"""

from __future__ import annotations

from typing import Any


class MeiguError(Exception):
    """Base class for all meigu.io API errors."""

    def __init__(
        self,
        message: str,
        *,
        status: int = 0,
        code: str = "",
        details: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(message)
        self.message = message
        self.status = status
        self.code = code
        self.details = details

    def __str__(self) -> str:
        if self.status:
            return f"[{self.status} {self.code}] {self.message}"
        return self.message


class BadRequestError(MeiguError):
    """400 — invalid parameters (e.g. malformed quarter date)."""


class AuthenticationError(MeiguError):
    """401 — missing, invalid, or revoked API key."""


class PlanRequiredError(MeiguError):
    """403 — endpoint requires a higher plan.

    Macro, short-interest and bulk endpoints require Pro or above.
    """


class NotFoundError(MeiguError):
    """404 — unknown ticker, CIK, slug, or route."""


class RateLimitError(MeiguError):
    """429 — daily quota exhausted (resets at 00:00 UTC).

    ``retry_after`` holds the server-suggested wait in seconds, if provided.
    """

    def __init__(
        self,
        message: str,
        *,
        status: int = 429,
        code: str = "RATE_LIMIT_EXCEEDED",
        retry_after: int | None = None,
        details: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(message, status=status, code=code, details=details)
        self.retry_after = retry_after


class ServerError(MeiguError):
    """5xx — transient upstream or server failure. Safe to retry."""


# 429 is handled explicitly in error_for_status (RateLimitError needs retry_after).
_STATUS_MAP: dict[int, type[MeiguError]] = {
    400: BadRequestError,
    401: AuthenticationError,
    403: PlanRequiredError,
    404: NotFoundError,
}


def error_for_status(
    status: int,
    code: str,
    message: str,
    retry_after: int | None = None,
    details: dict[str, Any] | None = None,
) -> MeiguError:
    """Build the appropriate :class:`MeiguError` subclass for an HTTP status."""
    if status == 429:
        return RateLimitError(
            message, code=code or "RATE_LIMIT_EXCEEDED", retry_after=retry_after, details=details
        )
    cls = _STATUS_MAP.get(status)
    if cls is not None:
        return cls(message, status=status, code=code, details=details)
    if status >= 500:
        return ServerError(message, status=status, code=code, details=details)
    return MeiguError(message, status=status, code=code, details=details)
