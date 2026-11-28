"""Authentication routes: register, login, profile."""

from fastapi import APIRouter
from sqlalchemy import select

from app.models import AppUser
from app.schemas.auth import LoginRequest, ProfileUpdate, RegisterRequest
from app.security.deps import CurrentUser, DbSession, user_public_dict
from app.security.passwords import hash_password, verify_password
from app.security.tokens import create_access_token
from app.utils.errors import ApiError, conflict, validation_error
from app.utils.responses import created, ok
from app.utils.serialization import jsonable

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


def _token_payload(user: AppUser) -> dict:
    token, expires_in = create_access_token(user.user_id, user.role)
    return {
        "access_token": token,
        "token_type": "bearer",
        "expires_in": expires_in,
        "user": jsonable(user_public_dict(user)),
    }


@router.post("/register", status_code=201)
def register(payload: RegisterRequest, db: DbSession):
    existing = db.scalars(select(AppUser).where(AppUser.email == payload.email)).first()
    if existing is not None:
        raise conflict("An account with this email already exists.", "EMAIL_ALREADY_REGISTERED")
    user = AppUser(
        full_name=payload.full_name,
        email=payload.email,
        password_hash=hash_password(payload.password),
        role="OPERATOR",
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return created(_token_payload(user), "Registration successful. Role is OPERATOR.")


@router.post("/login")
def login(payload: LoginRequest, db: DbSession):
    user = db.scalars(select(AppUser).where(AppUser.email == payload.email)).first()
    if user is None or not verify_password(payload.password, user.password_hash):
        raise ApiError(401, "INVALID_CREDENTIALS", "Email or password is incorrect.")
    return ok(_token_payload(user), "Login successful.")


@router.get("/profile")
def profile(user: CurrentUser):
    return ok(jsonable(user_public_dict(user)), "Profile retrieved.")


@router.patch("/profile")
def update_profile(payload: ProfileUpdate, user: CurrentUser, db: DbSession):
    if payload.new_password:
        if not payload.current_password or not verify_password(
            payload.current_password, user.password_hash
        ):
            raise validation_error("current_password is required and must be correct to change the password.")
        user.password_hash = hash_password(payload.new_password)
    if payload.full_name:
        user.full_name = payload.full_name
    db.commit()
    db.refresh(user)
    return ok(jsonable(user_public_dict(user)), "Profile updated.")
