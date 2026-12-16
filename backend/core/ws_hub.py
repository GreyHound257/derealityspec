import asyncio
from typing import Any, Optional
from fastapi import WebSocket


class PlotWsManager:
    """In-memory WebSocket connection hub for live plot inventory status broadcasts."""

    def __init__(self) -> None:
        self._connections: set[WebSocket] = set()
        self._lock = asyncio.Lock()

    async def connect(self, ws: WebSocket) -> None:
        await ws.accept()
        async with self._lock:
            self._connections.add(ws)

    async def disconnect(self, ws: WebSocket) -> None:
        async with self._lock:
            self._connections.discard(ws)

    async def broadcast_plot_update(
        self,
        estate_id: Optional[str] = None,
        plot_id: Optional[str] = None,
        status: Optional[str] = None,
        event: str = "plot_updated",
    ) -> None:
        async with self._lock:
            targets = list(self._connections)
        if not targets:
            return
        payload: dict[str, Any] = {
            "event": event,
            "estate_id": str(estate_id) if estate_id else None,
            "plot_id": str(plot_id) if plot_id else None,
            "status": status,
        }
        stale: list[WebSocket] = []
        for ws in targets:
            try:
                await ws.send_json(payload)
            except Exception:
                stale.append(ws)
        if stale:
            async with self._lock:
                for ws in stale:
                    self._connections.discard(ws)


plot_ws_manager = PlotWsManager()
