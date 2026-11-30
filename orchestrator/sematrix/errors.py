"""Errors with stable codes (docs/09-rpc-api.md)."""

from __future__ import annotations


class SematrixError(Exception):
    """Base error. `code` is stable and safe to show or translate; `detail` keeps the raw text."""

    def __init__(self, code: str, message: str, detail: str | None = None) -> None:
        super().__init__(f"{code}: {message}")
        self.code = code
        self.message = message
        self.detail = detail


class ModelError(SematrixError):
    """The ModelSpec is invalid."""


class DataError(SematrixError):
    """The data set does not fit the model."""


class RWorkerError(SematrixError):
    """The R worker failed, died, or timed out."""


class ResultError(SematrixError):
    """R output does not match the result catalog."""
