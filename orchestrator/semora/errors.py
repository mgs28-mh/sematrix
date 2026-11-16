"""Errors with stable codes (docs/09-rpc-api.md)."""

from __future__ import annotations


class SemoraError(Exception):
    """Base error. `code` is stable and safe to show or translate; `detail` keeps the raw text."""

    def __init__(self, code: str, message: str, detail: str | None = None) -> None:
        super().__init__(f"{code}: {message}")
        self.code = code
        self.message = message
        self.detail = detail


class ModelError(SemoraError):
    """The ModelSpec is invalid."""


class DataError(SemoraError):
    """The data set does not fit the model."""


class RWorkerError(SemoraError):
    """The R worker failed, died, or timed out."""


class ResultError(SemoraError):
    """R output does not match the result catalog."""
