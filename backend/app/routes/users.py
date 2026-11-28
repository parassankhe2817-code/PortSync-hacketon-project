"""Admin user management."""

from fastapi import APIRouter, Query
from sqlalchemy import func, or_, select

from app.models import Alert, AppUser, SimulationLog
from app.schemas.auth import UserCreate, UserUpdate
from app.security.deps import AdminUser, CurrentUser, DbSession, user_public_dict
from app.security.passwords import hash_password
from app.utils.errors import conflict, not_found
from app.utils.responses import created, no_content, ok, page_params, paginate
from app.utils.serialization import jsonable

router = APIRouter(prefix="/api/users", tags=["Users"])


@router.get("")
def list_users(
    db: DbSession,
    _: AdminUser,
    page: int = Query(1, ge=1),
    page_size: int | None = Query(None, ge=1, le=100),
    search: str | None = None,
    role: str | None = None,
):
    page, page_size = page_params(page, page_size)
    stmt = select(AppUser).order_by(AppUser.user_id)
    if search:
        like = f"%{search}%"
        stmt = stmt.where(or_(AppUser.full_name.ilike(like), AppUser.email.ilike(like)))
    if role:
        stmt = stmt.where(AppUser.role == role)
    users, meta = paginate(db, stmt, page, page_size)
    return ok(
        [jsonable(user_public_dict(u)) for u in users],
        "Users retrieved.",
        meta,
    )


@router.post("", status_code=201)
def create_user(payload: UserCreate, db: DbSession, _: AdminUser):
    existing = db.scalars(select(AppUser).where(AppUser.email == payload.email)).first()
    if existing is not None:
        raise conflict("An account with this email already exists.", "EMAIL_ALREADY_REGISTERED")
    user = AppUser(
        full_name=payload.full_name,
        email=payload.email,
        password_hash=hash_password(payload.password),
        role=payload.role,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return created(jsonable(user_public_dict(user)), "User created.")


@router.get("/{user_id}")
def get_user(user_id: int, db: DbSession, _: AdminUser):
    user = db.get(AppUser, user_id)
    if user is None:
        raise not_found("User", user_id)
    return ok(jsonable(user_public_dict(user)), "User retrieved.")


@router.patch("/{user_id}")
def update_user(user_id: int, payload: UserUpdate, db: DbSession, admin: AdminUser):
    user = db.get(AppUser, user_id)
    if user is None:
        raise not_found("User", user_id)
    if payload.role is not None:
        if user.user_id == admin.user_id and payload.role != "ADMIN":
            raise conflict("You cannot remove your own ADMIN role.", "SELF_ROLE_CHANGE")
        user.role = payload.role
    if payload.full_name is not None:
        user.full_name = payload.full_name
    if payload.password is not None:
        user.password_hash = hash_password(payload.password)
    db.commit()
    db.refresh(user)
    return ok(jsonable(user_public_dict(user)), "User updated.")


@router.delete("/{user_id}", status_code=204)
def delete_user(user_id: int, db: DbSession, admin: AdminUser):
    user = db.get(AppUser, user_id)
    if user is None:
        raise not_found("User", user_id)
    if user.user_id == admin.user_id:
        raise conflict("You cannot delete your own account.", "SELF_DELETE")
    referenced = (
        db.scalar(
            select(func.count()).select_from(Alert).where(Alert.acknowledged_by == user_id)
        )
        or 0
    ) + (
        db.scalar(
            select(func.count())
            .select_from(SimulationLog)
            .where(SimulationLog.created_by == user_id)
        )
        or 0
    )
    if referenced:
        raise conflict(
            "This user is referenced by alerts or simulations and cannot be deleted.",
            "USER_REFERENCED",
        )
    db.delete(user)
    db.commit()
    return no_content()
