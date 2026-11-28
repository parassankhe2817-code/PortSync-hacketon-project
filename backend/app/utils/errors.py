"""Domain errors mapped to the PortSync error envelope."""

from typing import Any


class ApiError(Exception):
    def __init__(
        self,
        status_code: int,
        code: str,
        message: str,
        details: Any = None,
    ) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message
        self.details = details


def not_found(entity: str, identifier: Any = None) -> ApiError:
    suffix = f" {identifier}" if identifier is not None else ""
    return ApiError(404, "NOT_FOUND", f"{entity}{suffix} was not found.")


def conflict(message: str, code: str = "CONFLICT", details: Any = None) -> ApiError:
    return ApiError(409, code, message, details)


def bad_request(message: str, code: str = "BAD_REQUEST", details: Any = None) -> ApiError:
    return ApiError(400, code, message, details)


def forbidden(message: str = "You do not have permission to perform this action.") -> ApiError:
    return ApiError(403, "FORBIDDEN", message)


def validation_error(message: str, details: Any = None) -> ApiError:
    return ApiError(422, "VALIDATION_ERROR", message, details)
