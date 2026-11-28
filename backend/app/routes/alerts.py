"""Alert routes: generation, filtering, acknowledge and resolve."""

from fastapi import APIRouter, Query
from sqlalchemy import func, select

from app.models import Alert
from app.schemas.alert import AlertCreate
from app.security.deps import DbSession, ManagerUser, OperatorUser
from app.services.alerts import (
    acknowledge_alert,
    create_alert_if_new,
    generate_alerts,
    resolve_alert,
)
from app.utils.errors import not_found
from app.utils.responses import created, ok, page_params, pagination_meta
from app.utils.serialization import model_to_dict
from app.websocket.manager import broadcast_event

router = APIRouter(prefix="/api/alerts", tags=["Alerts"])


@router.get("")
def list_alerts(
    db: DbSession,
    _: OperatorUser,
    page: int = Query(1, ge=1),
    page_size: int | None = Query(None, ge=1, le=100),
    severity: str | None = None,
    alert_type: str | None = None,
    status: str | None = None,
    equipment_id: int | None = None,
    ship_id: int | None = None,
    container_id: int | None = None,
):
    page, page_size = page_params(page, page_size)
    stmt = select(Alert).order_by(Alert.created_at.desc(), Alert.alert_id.desc())
    if severity:
        stmt = stmt.where(Alert.severity == severity)
    if alert_type:
        stmt = stmt.where(Alert.alert_type == alert_type)
    if status:
        stmt = stmt.where(Alert.status == status)
    if equipment_id:
        stmt = stmt.where(Alert.equipment_id == equipment_id)
    if ship_id:
        stmt = stmt.where(Alert.ship_id == ship_id)
    if container_id:
        stmt = stmt.where(Alert.container_id == container_id)
    total = int(db.scalar(select(func.count()).select_from(stmt.order_by(None).subquery())) or 0)
    alerts = db.scalars(stmt.offset((page - 1) * page_size).limit(page_size)).all()
    return ok(
        [model_to_dict(a) for a in alerts],
        "Alerts retrieved.",
        pagination_meta(total, page, page_size),
    )


@router.get("/summary")
def alert_summary(db: DbSession, _: OperatorUser):
    by_severity = {
        str(severity): int(count)
        for severity, count in db.execute(
            select(Alert.severity, func.count()).group_by(Alert.severity)
        ).all()
    }
    by_status = {
        str(status): int(count)
        for status, count in db.execute(
            select(Alert.status, func.count()).group_by(Alert.status)
        ).all()
    }
    return ok(
        {
            "by_severity": by_severity,
            "by_status": by_status,
            "open": by_status.get("OPEN", 0),
            "critical_open": int(
                db.scalar(
                    select(func.count())
                    .select_from(Alert)
                    .where(Alert.status == "OPEN", Alert.severity == "CRITICAL")
                )
                or 0
            ),
        },
        "Alert summary retrieved.",
    )


@router.post("", status_code=201)
async def create_alert(payload: AlertCreate, db: DbSession, _: ManagerUser):
    alert = create_alert_if_new(
        db,
        payload.alert_type,
        payload.message,
        payload.severity,
        payload.equipment_id,
        payload.ship_id,
        payload.container_id,
    )
    if alert is None:
        return ok(None, "An open alert with the same target and type already exists.")
    db.commit()
    db.refresh(alert)
    data = model_to_dict(alert)
    await broadcast_event("alert.created", "alert", alert.alert_id, data)
    return created(data, "Alert created.")


@router.post("/generate")
async def generate(db: DbSession, _: ManagerUser):
    created_alerts = generate_alerts(db)
    db.commit()
    for alert in created_alerts:
        db.refresh(alert)
        await broadcast_event("alert.created", "alert", alert.alert_id, model_to_dict(alert))
    return ok(
        {
            "created_count": len(created_alerts),
            "alerts": [model_to_dict(a) for a in created_alerts],
        },
        "Alert scan completed with de-duplication.",
    )


@router.get("/{alert_id}")
def get_alert(alert_id: int, db: DbSession, _: OperatorUser):
    alert = db.get(Alert, alert_id)
    if alert is None:
        raise not_found("Alert", alert_id)
    return ok(model_to_dict(alert), "Alert retrieved.")


@router.post("/{alert_id}/acknowledge")
async def acknowledge(alert_id: int, db: DbSession, user: OperatorUser):
    alert = db.get(Alert, alert_id)
    if alert is None:
        raise not_found("Alert", alert_id)
    acknowledge_alert(db, alert, user)
    db.commit()
    db.refresh(alert)
    data = model_to_dict(alert)
    await broadcast_event("alert.acknowledged", "alert", alert.alert_id, data)
    return ok(data, "Alert acknowledged.")


@router.post("/{alert_id}/resolve")
async def resolve(alert_id: int, db: DbSession, _: ManagerUser):
    alert = db.get(Alert, alert_id)
    if alert is None:
        raise not_found("Alert", alert_id)
    resolve_alert(db, alert)
    db.commit()
    db.refresh(alert)
    data = model_to_dict(alert)
    await broadcast_event("alert.resolved", "alert", alert.alert_id, data)
    return ok(data, "Alert resolved.")
