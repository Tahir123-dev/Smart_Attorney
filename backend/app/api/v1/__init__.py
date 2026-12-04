from __future__ import annotations

from fastapi import APIRouter

api_router = APIRouter()


@api_router.get("/status", tags=["status"])
async def api_status() -> dict[str, str]:
    return {"api": "v1", "status": "ok"}
