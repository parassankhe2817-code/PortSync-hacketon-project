"""WebSocket connection manager and broadcast helper."""

from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any

from fastapi import WebSocket

logger = logging.getLogger("portsync.websocket")


class ConnectionManager:
    def __init__(self) -> None:
        self.active_connections: set[WebSocket] = set()

    async def connect(self, websocket: WebSocket) -> None:
        await websocket.accept()
        self.active_connections.add(websocket)

    def disconnect(self, websocket: WebSocket) -> None:
        self.active_connections.discard(websocket)

    async def send_personal(self, websocket: WebSocket, message: dict) -> None:
        await websocket.send_json(message)

    async def broadcast(self, event: str, entity: str, entity_id: int | None, data: Any) -> None:
        message = {
            "event": event,
            "entity": entity,
            "id": entity_id,
            "data": data,
            "timestamp": datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z"),
        }
        stale: list[WebSocket] = []
        for connection in list(self.active_connections):
            try:
                await connection.send_json(message)
            except Exception:  # pragma: no cover - transport failures
                stale.append(connection)
        for connection in stale:
            self.disconnect(connection)
        if message["event"]:
            logger.debug("broadcast %s/%s", event, entity_id)


manager = ConnectionManager()


async def broadcast_event(
    event: str, entity: str, entity_id: int | None, data: Any
) -> None:
    """Broadcast after a successful commit; never raise into the request."""
    try:
        await manager.broadcast(event, entity, entity_id, data)
    except Exception:  # pragma: no cover
        logger.exception("websocket broadcast failed")
