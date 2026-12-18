from __future__ import annotations

import uuid
from datetime import datetime, timezone

from app.models.court_order import CourtOrderReply
from app.models.document import Document, DocumentStatus
from app.models.explainability import ExplainabilityReport


def test_health_endpoint(client) -> None:
    resp = client.get("/health")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok"}


def test_upload_rejects_unsupported_extension(client) -> None:
    resp = client.post(
        "/api/v1/documents/upload",
        files={"file": ("malware.exe", b"MZ\x90\x00", "application/octet-stream")},
    )
    assert resp.status_code == 415


def test_upload_valid_docx_dispatches_celery(client, monkeypatch, tmp_path) -> None:
    import io
    from docx import Document as DocxDoc
    from app.config import settings

    monkeypatch.setattr(settings, "UPLOAD_DIR", str(tmp_path))
    monkeypatch.setattr(settings, "MINIO_ENDPOINT", "")

    buf = io.BytesIO()
    d = DocxDoc()
    d.add_paragraph("Sample petition under Section 42 Specific Relief Act.")
    d.save(buf)

    sent_tasks: list[tuple[str, list[str]]] = []

    from app.api.v1 import documents as doc_routes

    monkeypatch.setattr(
        doc_routes.celery_app,
        "send_task",
        lambda name, args: sent_tasks.append((name, args)),
    )

    resp = client.post(
        "/api/v1/documents/upload",
        files={
            "file": (
                "petition.docx",
                buf.getvalue(),
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            )
        },
    )
    assert resp.status_code == 201
    payload = resp.json()
    assert payload["status"] == "PENDING"
    assert len(sent_tasks) == 1
    assert sent_tasks[0][0] == "app.workers.tasks.process_document_task"


def test_analysis_requires_extracted_document(client, fake_db) -> None:
    doc = Document(
        id=uuid.uuid4(),
        filename="a.pdf",
        original_filename="a.pdf",
        file_size_bytes=100,
        mime_type="application/pdf",
        status=DocumentStatus.PENDING,
        created_at=datetime.now(timezone.utc),
        updated_at=datetime.now(timezone.utc),
    )
    fake_db.queue_result(rows=[doc])

    resp = client.post("/api/v1/analysis/", json={"document_id": str(doc.id)})
    assert resp.status_code == 409


def test_court_order_generate_and_docx_download(client, fake_db) -> None:
    resp = client.post(
        "/api/v1/court-order/generate",
        json={
            "order_text": (
                "IN THE SINDH HIGH COURT, KARACHI\n"
                "Show Cause Notice dated 10/01/2026 under Article 199.\n"
                "Submit reply within 7 days."
            ),
            "respondent_name": "Bilal Raza",
        },
    )
    assert resp.status_code == 201
    data = resp.json()
    assert data["order_type"] == "SHOW_CAUSE_ORDER"
    assert data["response_deadline"] == "7 days"

    # Queue the persisted record for GET /{id}/docx
    record = next(obj for obj in fake_db.added if isinstance(obj, CourtOrderReply))
    fake_db.queue_result(rows=[record])

    docx_resp = client.get(f"/api/v1/court-order/{data['id']}/docx")
    assert docx_resp.status_code == 200
    assert docx_resp.content[:4] == b"PK\x03\x04"


def test_analytics_explain_and_summary(client, fake_db) -> None:
    resp = client.post(
        "/api/v1/analytics/explain",
        json={
            "case_summary": (
                "IN THE LAHORE HIGH COURT\n"
                "Suit under Section 42 Specific Relief Act 1877 and Order XXXIX Rule 1 CPC."
            )
        },
    )
    assert resp.status_code == 201
    data = resp.json()
    assert 0.0 <= data["predicted_probability"] <= 100.0
    assert len(data["top_contributions"]) == 5

    # Summary endpoint queries 6 scalars + 1 group_by + 1 recent list
    fake_db.queue_result(scalar_val=3)  # total_documents
    fake_db.queue_result(scalar_val=2)  # analyzed_documents
    fake_db.queue_result(scalar_val=10)  # total_corpus_chunks
    fake_db.queue_result(scalar_val=1)  # total_court_order_replies
    fake_db.queue_result(scalar_val=1)  # total_explainability_reports
    fake_db.queue_result(scalar_val=72.5)  # avg probability
    fake_db.queue_result(rows=[("PK", 8), ("UK", 1), ("IN", 1)])
    fake_db.queue_result(
        rows=[obj for obj in fake_db.added if isinstance(obj, ExplainabilityReport)]
    )

    sum_resp = client.get("/api/v1/analytics/summary")
    assert sum_resp.status_code == 200
    summary = sum_resp.json()
    assert summary["total_documents"] == 3
    assert summary["jurisdiction_breakdown"]["PK"] == 8


def test_internal_api_key_and_user_id_isolation(client, fake_db, monkeypatch) -> None:
    from app.config import settings

    monkeypatch.setattr(settings, "INTERNAL_API_KEY", "test-secret-key")

    # /health stays open for container healthchecks
    assert client.get("/health").status_code == 200

    # Missing or wrong internal key is rejected on /api/v1/*
    assert client.get("/api/v1/documents/").status_code == 401
    assert client.get("/api/v1/documents/", headers={"X-Internal-Api-Key": "wrong"}).status_code == 401

    # Valid internal key without X-User-Id is rejected on user-scoped routes (non-admin)
    assert client.get("/api/v1/documents/", headers={"X-Internal-Api-Key": "test-secret-key"}).status_code == 401

    # Valid internal key + X-User-Id succeeds and scopes query
    fake_db.queue_result(rows=[])
    ok = client.get(
        "/api/v1/documents/",
        headers={"X-Internal-Api-Key": "test-secret-key", "X-User-Id": "user-a"},
    )
    assert ok.status_code == 200
    assert ok.json() == []

    # Admin role can query across users without X-User-Id
    fake_db.queue_result(rows=[])
    admin_ok = client.get(
        "/api/v1/documents/",
        headers={"X-Internal-Api-Key": "test-secret-key", "X-User-Role": "admin"},
    )
    assert admin_ok.status_code == 200


def test_storage_service_encrypts_and_decrypts_round_trip(tmp_path, monkeypatch) -> None:
    import asyncio
    from app.config import settings
    from app.services.storage_service import DocumentStorageService, _AESGCM_AVAILABLE

    monkeypatch.setattr(settings, "UPLOAD_DIR", str(tmp_path))
    monkeypatch.setattr(settings, "MINIO_ENDPOINT", "")
    monkeypatch.setattr(settings, "STORAGE_ENCRYPTION_KEY", "unit-test-aes256-key")

    svc = DocumentStorageService()
    original = b"PK\x03\x04CONFIDENTIAL_PAKISTANI_LEGAL_PETITION"
    stored = asyncio.run(svc.save_document("sample.docx", original, "application/vnd.openxmlformats-officedocument.wordprocessingml.document"))

    assert stored.storage_backend == "local"
    raw_on_disk = (tmp_path / stored.storage_key).read_bytes()
    if _AESGCM_AVAILABLE:
        assert stored.is_encrypted is True
        assert raw_on_disk.startswith(b"SAENC1")
        assert b"CONFIDENTIAL_PAKISTANI_LEGAL_PETITION" not in raw_on_disk
    else:
        assert stored.is_encrypted is False

    decrypted = asyncio.run(svc.read_document(stored.storage_key, stored.storage_backend))
    assert decrypted == original

    # Decrypted temp file helper cleans up automatically
    with svc.decrypted_temp_file(decrypted, suffix=".docx") as temp_path:
        assert temp_path.is_file()
        assert temp_path.read_bytes() == original
    assert not temp_path.exists()
