"""Password hashing helpers (bcrypt)."""

import bcrypt

from app.utils.errors import ApiError


def hash_password(password: str) -> str:
    if not password or len(password) < 6:
        raise ApiError(422, "WEAK_PASSWORD", "Password must be at least 6 characters long.")
    if len(password.encode("utf-8")) > 72:
        raise ApiError(422, "PASSWORD_TOO_LONG", "Password must not exceed 72 bytes.")
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))
    except (ValueError, TypeError):
        return False
