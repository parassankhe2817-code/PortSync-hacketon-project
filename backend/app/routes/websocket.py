"""WebSocket endpoint: /ws/portsync (JWT via query string)."""

from __future__ import annotations

import logging

from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect

from app.config import settings
from app.database.connection import SessionLocal
from app.models import AppUser
from app.security.tokens import decode_access_token
from app.utils.errors import ApiError
from app.websocket.manager import manager

logger = logging.getLogger("portsync.websocket")
router = APIRouter()


def _authenticate(token: str | None) -> AppUser | None:
    if not settings.ws_require_token:
        return None
    if not token:
        raise ApiError(401, "NOT_AUTHENTICATED", "A token query parameter is required.")
    payload = decode_access_token(token)
    try:
        user_id = int(payload.get("sub", ""))
    except (TypeError, ValueError) as exc:
        raise ApiError(401, "INVALID_TOKEN", "The token subject is invalid.") from exc
    with SessionLocal() as db:
        user = db.get(AppUser, user_id)
        if user is None:
            raise ApiError(401, "INVALID_TOKEN", "The token user no longer exists.")
        db.expunge(user)
        return user


@router.websocket("/ws/portsync")
async def portsync_socket(websocket: WebSocket, token: str | None = Query(default=None)):
    try:
        user = _authenticate(token)
    except ApiError as exc:
        await websocket.close(code=4401, reason=exc.message)
        return

    await manager.connect(websocket)
    try:
        await websocket.send_json(
            {
                "event": "connected",
                "entity": "portsync",
                "id": None,
                "data": {
                    "message": "Connected to the PortSync live event stream.",
                    "user_id": user.user_id if user else None,
                    "role": user.role if user else None,
                    "token_required": settings.ws_require_token,
                },
            }
        )
        while True:
            message = await websocket.receive_text()
            if message.strip().lower() in {"ping", '"ping"'}:
                await websocket.send_json({"event": "pong", "entity": "portsync", "id": None, "data": {}})
            else:
                await websocket.send_json(
                    {
                        "event": "echo",
                        "entity": "portsync",
                        "id": None,
                        "data": {"received": message[:500]},
                    }
                )
    except WebSocketDisconnect:
        pass
    except Exception:  # pragma: no cover - transport failures
        logger.exception("websocket session failed")
    finally:
        manager.disconnect(websocket)
