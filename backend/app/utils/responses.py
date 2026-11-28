"""Consistent success/error envelopes and pagination helpers."""

from __future__ import annotations

from typing import Any

from fastapi import Query
from fastapi.responses import JSONResponse, Response
from sqlalchemy import Select, func, select
from sqlalchemy.orm import Session

from app.config import settings
from app.utils.serialization import jsonable


def ok(
    data: Any = None,
    message: str = "Request successful.",
    meta: dict | None = None,
    status_code: int = 200,
) -> JSONResponse:
    return JSONResponse(
        status_code=status_code,
        content={
            "success": True,
            "data": jsonable(data),
            "message": message,
            "meta": jsonable(meta or {}),
        },
    )


def created(data: Any = None, message: str = "Resource created.") -> JSONResponse:
    return ok(data, message, status_code=201)


def no_content() -> Response:
    return Response(status_code=204)


def pagination_meta(total: int, page: int, page_size: int) -> dict:
    pages = (total + page_size - 1) // page_size if page_size else 0
    return {
        "pagination": {
            "page": page,
            "page_size": page_size,
            "total": total,
            "total_pages": pages,
            "has_next": page < pages,
            "has_previous": page > 1,
        }
    }


def page_params(
    page: int = Query(1, ge=1, description="1-based page number"),
    page_size: int | None = Query(
        None, ge=1, le=settings.max_page_size, description="Items per page"
    ),
) -> tuple[int, int]:
    return page, page_size or settings.default_page_size


def paginate(
    db: Session, stmt: Select, page: int, page_size: int
) -> tuple[list[Any], dict]:
    total = int(db.scalar(select(func.count()).select_from(stmt.order_by(None).subquery())) or 0)
    rows = db.scalars(stmt.offset((page - 1) * page_size).limit(page_size)).all()
    return list(rows), pagination_meta(total, page, page_size)
