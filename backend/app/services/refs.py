"""Small shared service helpers."""

from typing import TypeVar

from sqlalchemy.orm import Session

from app.models import Base
from app.utils.errors import not_found

T = TypeVar("T", bound=Base)


def get_or_404(db: Session, model: type[T], identifier: int, label: str | None = None) -> T:
    obj = db.get(model, identifier)
    if obj is None:
        raise not_found(label or model.__name__, identifier)
    return obj
