from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any
from unittest.mock import AsyncMock, MagicMock

import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.database import get_db
from app.main import create_app


class FakeResult:
    """Minimal SQLAlchemy Execute Result mock for API route tests."""

    def __init__(self, rows: list[Any] | None = None, scalar_val: Any = None) -> None:
        self._rows = rows or []
        self._scalar_val = scalar_val

    def scalar(self) -> Any:
        if self._scalar_val is not None:
            return self._scalar_val
        return self._rows[0] if self._rows else None

    def scalar_one_or_none(self) -> Any:
        return self._rows[0] if self._rows else None

    def one_or_none(self) -> Any:
        return self._rows[0] if self._rows else None

    def fetchall(self) -> list[Any]:
        return list(self._rows)

    def all(self) -> list[Any]:
        return list(self._rows)

    def scalars(self) -> "FakeResult":
        return self


class FakeAsyncSession:
    """In-memory AsyncSession double supporting add/commit/refresh/execute."""

    def __init__(self) -> None:
        self.added: list[Any] = []
        self.execute_results: list[FakeResult] = []
        self.committed = False
        self.rolled_back = False

    def queue_result(self, rows: list[Any] | None = None, scalar_val: Any = None) -> None:
        self.execute_results.append(FakeResult(rows=rows, scalar_val=scalar_val))

    def add(self, obj: Any) -> None:
        if getattr(obj, "id", None) is None:
            obj.id = uuid.uuid4()
        if hasattr(obj, "created_at") and getattr(obj, "created_at", None) is None:
            obj.created_at = datetime.now(timezone.utc)
        if hasattr(obj, "updated_at") and getattr(obj, "updated_at", None) is None:
            obj.updated_at = datetime.now(timezone.utc)
        self.added.append(obj)

    async def commit(self) -> None:
        self.committed = True

    async def rollback(self) -> None:
        self.rolled_back = True

    async def refresh(self, obj: Any) -> None:
        if getattr(obj, "id", None) is None:
            obj.id = uuid.uuid4()
        if hasattr(obj, "created_at") and getattr(obj, "created_at", None) is None:
            obj.created_at = datetime.now(timezone.utc)

    async def execute(self, *_args: Any, **_kwargs: Any) -> FakeResult:
        if self.execute_results:
            return self.execute_results.pop(0)
        return FakeResult()


@pytest.fixture
def fake_db() -> FakeAsyncSession:
    return FakeAsyncSession()


@pytest.fixture
def client(fake_db: FakeAsyncSession, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    """FastAPI TestClient with mocked DB dependency and no-op lifespan."""
    # Default tests run without requiring X-Internal-Api-Key unless explicitly tested
    monkeypatch.setattr(settings, "INTERNAL_API_KEY", "")
    app = create_app()

    async def _override_get_db():
        yield fake_db

    app.dependency_overrides[get_db] = _override_get_db
    # Avoid real DB connection during TestClient lifespan
    app.router.lifespan_context = lambda _app: _noop_lifespan()

    with TestClient(app) as tc:
        yield tc

    app.dependency_overrides.clear()


from contextlib import asynccontextmanager


@asynccontextmanager
async def _noop_lifespan():
    yield
