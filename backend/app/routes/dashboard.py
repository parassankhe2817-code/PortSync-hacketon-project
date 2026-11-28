"""Dashboard routes backed by live database aggregates."""

from fastapi import APIRouter, Query

from app.security.deps import DbSession, OperatorUser
from app.services.dashboard import build_dashboard, crane_utilization
from app.utils.responses import ok

router = APIRouter(prefix="/api/dashboard", tags=["Dashboard"])


@router.get("")
def dashboard(
    db: DbSession,
    _: OperatorUser,
    crane_days: int = Query(7, ge=1, le=90, description="Crane utilisation window in days"),
):
    return ok(build_dashboard(db, crane_days=crane_days), "Dashboard statistics retrieved.")


@router.get("/crane-utilization")
def cranes_utilization(
    db: DbSession,
    _: OperatorUser,
    days: int = Query(7, ge=1, le=90),
):
    return ok(
        crane_utilization(db, days=days),
        f"Crane utilisation for the last {days} day(s) retrieved.",
    )
