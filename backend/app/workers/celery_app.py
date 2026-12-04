from __future__ import annotations

import os
from celery import Celery

from app.config import settings

celery_app = Celery(
    "smart_attorney_tasks",
    broker=settings.REDIS_URL,
    backend=settings.REDIS_URL,
    include=["app.workers.tasks"],
)

celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
    task_track_started=True,
    task_time_limit=600,       # 10 minute hard timeout
    task_soft_time_limit=300,  # 5 minute soft timeout
    result_expires=3600,       # 1 hour TTL on task results
    task_routes={
        "app.workers.tasks.process_document_task": {"queue": "document_processing"},
        "app.workers.tasks.run_analysis_task": {"queue": "analysis"},
    },
)
