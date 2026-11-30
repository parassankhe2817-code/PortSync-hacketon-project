"""PortSync FastAPI application entry point."""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError, SQLAlchemyError

from app.config import settings
from app.database.connection import SessionLocal
from app.routes import (
    alerts,
    assignments,
    auth,
    berths,
    containers,
    cranes,
    dashboard,
    dispatch,
    docks,
    drivers,
    maintenance,
    operations,
    recommendations,
    ships,
    simulations,
    twin,
    users,
    vehicles,
    warehouses,
    websocket,
)
from app.utils.errors import ApiError
from app.utils.serialization import jsonable

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)-8s %(name)s: %(message)s",
)
logger = logging.getLogger("portsync")


@asynccontextmanager
async def lifespan(_: FastAPI):
    try:
        from app.database.initialization import initialize_database

        report = initialize_database(verbose=True)
        logger.info(
            "database ready: %s/18 tables, %s/2 views, %s/14 indexes",
            report["tables_found"],
            report["views_found"],
            report["indexes_found"],
        )
    except Exception:  # pragma: no cover - depends on the database being reachable
        logger.exception(
            "database initialisation failed - check DATABASE_URL / the PostgreSQL "
            "service and rerun `python -m app.database.initialization`"
        )
    yield


app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    description=(
        "Backend for a digital twin of a port: ships, docks, berths, cranes, vehicles, "
        "drivers, warehouses, containers, operations, dispatch, maintenance, alerts, "
        "recommendations, what-if simulations and a live WebSocket stream."
    ),
    lifespan=lifespan,
)

# CORS: exact origins come from CORS_ORIGINS (comma separated); dynamic hosts
# such as Vercel preview deployments can be matched with CORS_ORIGIN_REGEX.
_app_origins = settings.cors_origin_list
if not _app_origins:
    # No CORS_ORIGINS configured: keep local development working, and on a
    # deployed API accept the browser origin of any frontend (Vercel, a custom
    # domain, ...) instead of silently blocking every request.
    _app_origins = (
        ["*"]
        if settings.is_production
        else ["http://localhost:5173", "http://localhost:3000"]
    )
_app_origin_regex = settings.cors_origin_regex.strip() or None
app.add_middleware(
    CORSMiddleware,
    allow_origins=_app_origins,
    allow_origin_regex=_app_origin_regex,
    # Authentication uses bearer tokens in localStorage, never cookies, so
    # credentialed CORS is not needed. Leaving it off is also what lets the
    # `*` fallback above work for every frontend origin.
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(ApiError)
async def api_error_handler(_: Request, exc: ApiError) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status_code,
        content={
            "success": False,
            "error": {
                "code": exc.code,
                "message": exc.message,
                "details": jsonable(exc.details),
            },
        },
    )


@app.exception_handler(RequestValidationError)
async def validation_handler(_: Request, exc: RequestValidationError) -> JSONResponse:
    return JSONResponse(
        status_code=422,
        content={
            "success": False,
            "error": {
                "code": "VALIDATION_ERROR",
                "message": "Request validation failed.",
                "details": jsonable(exc.errors()),
            },
        },
    )


@app.exception_handler(IntegrityError)
async def integrity_handler(_: Request, exc: IntegrityError) -> JSONResponse:
    logger.warning("database constraint violation: %s", exc.orig)
    return JSONResponse(
        status_code=409,
        content={
            "success": False,
            "error": {
                "code": "DATABASE_CONSTRAINT",
                "message": "The request violates a database constraint.",
                "details": None,
            },
        },
    )


for router_module in (
    auth,
    users,
    ships,
    docks,
    berths,
    cranes,
    vehicles,
    drivers,
    warehouses,
    containers,
    operations,
    assignments,
    dispatch,
    maintenance,
    alerts,
    simulations,
    recommendations,
    dashboard,
    twin,
    websocket,
):
    app.include_router(router_module.router)


# Render's port scan and health check probe with HEAD as well as GET, so both
# routes must answer HEAD (FastAPI only registers the methods listed here).
@app.api_route("/", methods=["GET", "HEAD"], tags=["Health"])
def root(request: Request):
    if request.method == "HEAD":
        return Response(status_code=200, media_type="application/json")
    return {
        "success": True,
        "data": {
            "name": settings.app_name,
            "version": settings.app_version,
            "environment": settings.environment,
            "docs": "/docs",
            "openapi": "/openapi.json",
            "websocket": "/ws/portsync",
        },
        "message": "PortSync API is running.",
        "meta": {},
    }


@app.api_route("/api/health", methods=["GET", "HEAD"], tags=["Health"])
def health(request: Request):
    database = "unknown"
    try:
        with SessionLocal() as db:
            db.execute(text("SELECT 1"))
        database = "up"
    except SQLAlchemyError:
        database = "down"
    status_code = 200 if database == "up" else 503
    if request.method == "HEAD":
        return Response(status_code=status_code, media_type="application/json")
    return JSONResponse(
        status_code=status_code,
        content={
            "success": database == "up",
            "data": {
                "status": "ok" if database == "up" else "degraded",
                "database": database,
                "version": settings.app_version,
            },
            "message": "PortSync health check.",
            "meta": {},
        },
    )
