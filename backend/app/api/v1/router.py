from __future__ import annotations

from fastapi import APIRouter, Depends

from app.api.v1.analytics import router as analytics_router
from app.api.v1.analysis import router as analysis_router
from app.api.v1.court_order import router as court_order_router
from app.api.v1.documents import router as documents_router
from app.api.v1.search import router as search_router
from app.core.security import verify_internal_api_key

api_router = APIRouter(dependencies=[Depends(verify_internal_api_key)])

api_router.include_router(documents_router, prefix="/documents", tags=["documents"])
api_router.include_router(analysis_router, prefix="/analysis", tags=["analysis"])
api_router.include_router(search_router, prefix="/search", tags=["search"])
api_router.include_router(court_order_router, prefix="/court-order", tags=["court-order"])
api_router.include_router(analytics_router, prefix="/analytics", tags=["analytics"])
