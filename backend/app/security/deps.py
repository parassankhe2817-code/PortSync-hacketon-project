"""Authentication dependencies and role guards."""

from typing import Annotated

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.database.connection import get_db
from app.models import AppUser
from app.security.tokens import decode_access_token
from app.utils.errors import ApiError, forbidden

bearer_scheme = HTTPBearer(auto_error=False)

DbSession = Annotated[Session, Depends(get_db)]


def get_current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
    db: DbSession,
) -> AppUser:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise ApiError(401, "NOT_AUTHENTICATED", "A Bearer access token is required.")
    payload = decode_access_token(credentials.credentials)
    try:
        user_id = int(payload.get("sub", ""))
    except (TypeError, ValueError) as exc:
        raise ApiError(401, "INVALID_TOKEN", "The access token subject is invalid.") from exc
    user = db.get(AppUser, user_id)
    if user is None:
        raise ApiError(401, "INVALID_TOKEN", "The user for this token no longer exists.")
    return user


CurrentUser = Annotated[AppUser, Depends(get_current_user)]


def require_roles(*roles: str):
    def dependency(user: CurrentUser) -> AppUser:
        if user.role not in roles:
            raise forbidden(
                f"This action requires one of the following roles: {', '.join(roles)}."
            )
        return user

    return dependency


AdminUser = Annotated[AppUser, Depends(require_roles("ADMIN"))]
ManagerUser = Annotated[AppUser, Depends(require_roles("ADMIN", "PORT_MANAGER"))]
OperatorUser = Annotated[
    AppUser, Depends(require_roles("ADMIN", "PORT_MANAGER", "OPERATOR"))
]


def user_public_dict(user: AppUser) -> dict:
    return {
        "user_id": user.user_id,
        "full_name": user.full_name,
        "email": user.email,
        "role": user.role,
        "created_at": user.created_at,
    }
