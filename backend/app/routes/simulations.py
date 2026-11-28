"""What-if simulation routes: create, review, approve and apply."""

from fastapi import APIRouter, Query
from sqlalchemy import func, select

from app.models import SimulationLog
from app.schemas.simulation import SimulationCreate, SimulationStatusUpdate
from app.security.deps import DbSession, ManagerUser, OperatorUser
from app.services.simulation_engine import (
    apply_simulation,
    build_simulation,
    save_simulation,
)
from app.utils.errors import conflict, not_found
from app.utils.responses import created, ok, page_params, pagination_meta
from app.utils.serialization import model_to_dict
from app.websocket.manager import broadcast_event

router = APIRouter(prefix="/api/simulations", tags=["What-if Simulations"])


@router.get("")
def list_simulations(
    db: DbSession,
    _: OperatorUser,
    page: int = Query(1, ge=1),
    page_size: int | None = Query(None, ge=1, le=100),
    simulation_type: str | None = None,
    status: str | None = None,
):
    page, page_size = page_params(page, page_size)
    stmt = select(SimulationLog).order_by(SimulationLog.simulation_id.desc())
    if simulation_type:
        stmt = stmt.where(SimulationLog.simulation_type == simulation_type)
    if status:
        stmt = stmt.where(SimulationLog.status == status)
    total = int(db.scalar(select(func.count()).select_from(stmt.order_by(None).subquery())) or 0)
    simulations = db.scalars(stmt.offset((page - 1) * page_size).limit(page_size)).all()
    return ok(
        [model_to_dict(s) for s in simulations],
        "Simulations retrieved.",
        pagination_meta(total, page, page_size),
    )


@router.post("", status_code=201)
async def create_simulation(
    payload: SimulationCreate, db: DbSession, user: OperatorUser
):
    result = build_simulation(
        db,
        payload.simulation_type,
        payload.scenario_description,
        payload.affected_equipment_id,
        payload.affected_dock_id,
    )
    simulation = save_simulation(
        db,
        payload.simulation_type,
        payload.scenario_description,
        result,
        user.user_id,
        payload.affected_equipment_id,
        payload.affected_dock_id,
    )
    db.commit()
    db.refresh(simulation)
    data = model_to_dict(simulation)
    await broadcast_event("simulation.created", "simulation_log", simulation.simulation_id, data)
    return created(data, "Simulation created. No operational data was changed.")


@router.get("/{simulation_id}")
def get_simulation(simulation_id: int, db: DbSession, _: OperatorUser):
    simulation = db.get(SimulationLog, simulation_id)
    if simulation is None:
        raise not_found("Simulation", simulation_id)
    return ok(model_to_dict(simulation), "Simulation retrieved.")


@router.patch("/{simulation_id}/status")
async def update_simulation_status(
    simulation_id: int, payload: SimulationStatusUpdate, db: DbSession, _: ManagerUser
):
    simulation = db.get(SimulationLog, simulation_id)
    if simulation is None:
        raise not_found("Simulation", simulation_id)
    if payload.status == "CREATED":
        raise conflict("A simulation cannot be moved back to CREATED.", "INVALID_SIMULATION_STATUS")
    if simulation.status == "REJECTED":
        raise conflict("A rejected simulation cannot change status.", "INVALID_SIMULATION_STATUS")
    simulation.status = payload.status
    db.commit()
    db.refresh(simulation)
    data = model_to_dict(simulation)
    await broadcast_event("simulation.status_changed", "simulation_log", simulation.simulation_id, data)
    return ok(data, "Simulation status updated.")


@router.post("/{simulation_id}/apply")
async def apply(simulation_id: int, db: DbSession, _: ManagerUser):
    simulation = db.get(SimulationLog, simulation_id)
    if simulation is None:
        raise not_found("Simulation", simulation_id)
    applied = apply_simulation(db, simulation)
    db.commit()
    db.refresh(simulation)
    data = model_to_dict(simulation)
    await broadcast_event("simulation.applied", "simulation_log", simulation.simulation_id, data)
    return ok(
        {"simulation": data, "applied_steps": applied},
        "Approved simulation applied in a single transaction.",
    )
