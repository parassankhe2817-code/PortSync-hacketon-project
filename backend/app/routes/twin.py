"""Digital twin routes: one consolidated, read-only port state."""

from fastapi import APIRouter

from app.security.deps import DbSession, OperatorUser
from app.services.twin import build_twin_state
from app.utils.responses import ok

router = APIRouter(prefix="/api/digital-twin", tags=["Digital Twin"])


@router.get("/state")
def twin_state(db: DbSession, _: OperatorUser):
    return ok(build_twin_state(db), "Digital twin state retrieved.")


@router.get("/summary")
def twin_summary(db: DbSession, _: OperatorUser):
    state = build_twin_state(db)
    return ok(
        {
            "generated_at": state["generated_at"],
            "counts": state["counts"],
            "docks": state["docks"],
            "active_dispatches": state["active_dispatches"],
            "alerts": state["alerts"],
        },
        "Digital twin summary retrieved.",
    )
