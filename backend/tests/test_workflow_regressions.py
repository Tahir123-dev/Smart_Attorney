from __future__ import annotations

import io
from types import SimpleNamespace
from unittest.mock import AsyncMock
from uuid import uuid4

import pytest
from docx import Document as WordDocument

from app.config import settings
from app.models.analysis import AnalysisResult, AnalysisStatus
from app.models.document import Document, DocumentStatus
from app.services.agent_system import LegalAgentSystem
from app.services.court_order_service import COURT_ORDER_DISCLAIMER, CourtOrderService
from app.services.nlp_pipeline import NLPPipeline
from app.services.rag_pipeline import RAGPipeline, ScoredChunk
from app.utils.text_processing import audit_citations
from app.workers import tasks

HIT = {"citation": "PLD 2021 SC 456", "title": "Test authority", "content": "Test excerpt"}


@pytest.mark.asyncio
@pytest.mark.parametrize("reference", [
    "2099 SCMR 8888", "PLD 2099 SC 885", "2099 CLC 1234", "2099 YLR 2288",
    "AIR 2099 SC 882", "(2099) 3 SCC 812", "[2099] UKSC 881", "[2099] EWCA Civ 777",
    "Section 8888 PPC", "Article 9999 of the Constitution of Pakistan", "PLD 2021 SC 4567",
])
async def test_unsupported_citations_are_removed_from_both_drafts(reference):
    for hits in ([HIT], []):
        state = await LegalAgentSystem()._critic_agent({
            "draft_report": reference, "raw_text": reference, "retrieved_precedents": hits,
        })
        assert not state["is_verified"]
        assert reference not in state["draft_report"]
        ok, warnings, clean = CourtOrderService()._verify_citations(reference, hits)
        assert not ok and warnings and reference not in clean


@pytest.mark.parametrize("ref", ["PLD 2021 SC 456", "[2020] UKSC 4", "(2019) 5 SCC 10", "Section 420"])
def test_whole_recognized_identifier_is_accepted(ref):
    assert audit_citations(ref, [{"citation": ref}]) == (True, [])
    assert not audit_citations("No authorities.", [{"citation": ref}])[0]


@pytest.mark.asyncio
async def test_critic_rewrites_twice_then_flags_review():
    service = LegalAgentSystem(SimpleNamespace(search=AsyncMock(return_value=[HIT])))
    service.llm = SimpleNamespace(ainvoke=AsyncMock(return_value=SimpleNamespace(content="2099 SCMR 8888")))
    result = await service.run({"raw_text": "The deposit was withheld.", "extracted_entities": {}})
    assert service.llm.ainvoke.await_count == 3
    assert result["retry_count"] == 2 and not result["is_verified"]
    assert "review required" in result["draft_report"]
    assert "2099 SCMR 8888" not in result["draft_report"]
    assert "The deposit was withheld" in result["draft_report"]


@pytest.mark.asyncio
async def test_offline_report_and_query_preserve_facts():
    rag = SimpleNamespace(search=AsyncMock(return_value=[]))
    system = LegalAgentSystem(rag)
    system.llm = None
    facts = "My supplier kept the deposit. I paid PKR 240,000."
    state = await system.run({"raw_text": facts, "extracted_entities": {"claim_amount_pkr": 240000}})
    assert facts in state["draft_report"]
    assert "240,000.00" in state["draft_report"]
    assert facts in rag.search.await_args.args
    assert not state["is_verified"]


@pytest.mark.asyncio
async def test_offline_retrieval_uses_distinct_keyword_results():
    rag = RAGPipeline()
    rag._openai_client = rag._cohere_client = None
    hits = [ScoredChunk(str(i), label, "test", "test", 1, "UK", "JUDGMENT")
            for i, label in enumerate(["A", "A", "B"])]
    rag._sparse_search = AsyncMock(return_value=hits)
    rag.embed_text = AsyncMock(side_effect=AssertionError("No hash vectors in search"))
    assert await rag._dense_search("deposit") == []
    rows = await rag.search("deposit")
    assert [r["citation"] for r in rows] == ["A", "B"]
    assert all(r["retrieval_mode"] == "keyword" for r in rows)


@pytest.mark.asyncio
async def test_ner_party_styles_units_and_court_location():
    nlp = NLPPipeline()
    result = await nlp.extract_entities("District Court, Hyderabad\nPlaintiff: Tariq Aziz\nDefendant: Bilal Khan\n"
                                        "March 5, 2025. PKR 1 billion. The bank is in Islamabad.")
    assert result.court_name == "District Court" and result.jurisdiction_city == "Hyderabad"
    assert result.claim_amount_pkr == 1_000_000_000
    assert result.disputed_dates == ["March 5, 2025"]
    assert result.petitioners == ["Tariq Aziz"] and result.respondents == ["Bilal Khan"]
    result = await nlp.extract_entities("Saira Khan v. Imran Ali\nRs. 2 lakh")
    assert result.petitioners == ["Saira Khan"] and result.respondents == ["Imran Ali"]
    assert result.claim_amount_pkr == 200000


def test_deadlines_mixed_notices_and_docx_disclaimer():
    svc = CourtOrderService()
    assert svc.classify_order("Criminal summons concerning FIR No. 17/2026")[0] == "CRIMINAL_SUMMONS"
    assert svc.classify_order("Show cause notice regarding a stay order")[0] == "SHOW_CAUSE_ORDER"
    assert svc.extract_deadline("Reply on or before 12 April 2027.") == "12 April 2027"
    assert svc.extract_deadline("Appear on 22/02/2027. Reply by 15/02/2027.") == "15/02/2027"
    obj = SimpleNamespace(issuing_court="Test", case_number=None, order_type="FIR", applicable_procedure="",
                          draft_reply_md="Draft without a disclaimer", verified=False)
    word = WordDocument(io.BytesIO(svc.export_docx(obj)))
    text = "\n".join(p.text for p in word.paragraphs)
    assert COURT_ORDER_DISCLAIMER in text and "review required" in text


def test_typed_case_has_owner_and_dispatches_once(client, fake_db, monkeypatch, tmp_path):
    monkeypatch.setattr(settings, "UPLOAD_DIR", str(tmp_path))
    monkeypatch.setattr(settings, "MINIO_ENDPOINT", "")
    calls = []
    monkeypatch.setattr(tasks.celery_app, "send_task", lambda name, args: calls.append(args))
    r = client.post("/api/v1/analysis/", json={"case_summary": "My deposit was withheld."},
                    headers={"X-User-Id": "sample-client"})
    assert r.status_code == 201
    doc = next(x for x in fake_db.added if isinstance(x, Document))
    assert doc.owner_user_id == "sample-client" and doc.filename.endswith(".txt")
    assert calls == [[r.json()["id"], str(doc.id), True]]
    for invalid in ({}, {"case_summary": "  "}, {"case_summary": "facts", "document_id": str(uuid4())}):
        assert client.post("/api/v1/analysis/", json=invalid).status_code == 422


@pytest.mark.asyncio
async def test_terminal_worker_error_marks_both_rows_and_disposes_loop_connections(monkeypatch):
    doc = Document(id=uuid4(), status=DocumentStatus.PROCESSING)
    analysis = AnalysisResult(id=uuid4(), status=AnalysisStatus.PENDING)
    db = AsyncMock()
    db.get.side_effect = [doc, analysis]
    context = AsyncMock()
    context.__aenter__.return_value = db
    monkeypatch.setattr(tasks, "async_session_factory", lambda: context)
    monkeypatch.setattr(tasks, "_async_process_document", AsyncMock(side_effect=RuntimeError("temporary")))
    dispose = AsyncMock()
    monkeypatch.setattr(tasks, "engine", SimpleNamespace(dispose=dispose))
    with pytest.raises(RuntimeError):
        await tasks._run_job(str(doc.id), str(analysis.id), True, True)
    assert doc.status == DocumentStatus.FAILED and analysis.status == AnalysisStatus.FAILED
    db.commit.assert_awaited_once()
    dispose.assert_awaited_once()

def test_check_statute_as_well_as_section_number():
    sources = [{"citation": "Code of Civil Procedure 1908, Section 73 (Part 1)"}]
    assert audit_citations("Section 73 CPC", sources) == (True, [])
    assert not audit_citations("Section 73 of the Contract Act 1872", sources)[0]
    assert not audit_citations("Sections 73, 9001 and 9002 CPC", sources)[0]


@pytest.mark.asyncio
async def test_invalid_user_citation_does_not_regenerate_a_supported_model_draft():
    service = LegalAgentSystem(SimpleNamespace(search=AsyncMock(return_value=[HIT])))
    service.llm = SimpleNamespace(ainvoke=AsyncMock(return_value=SimpleNamespace(content=HIT["citation"])))
    result = await service.run({"raw_text": "My notice cites 2099 SCMR 8888.", "extracted_entities": {}})
    assert service.llm.ainvoke.await_count == 1
    assert not result["is_verified"] and "review required" in result["draft_report"]
    assert "2099 SCMR 8888" not in result["draft_report"]


def test_embed_endpoint_declines_to_make_up_vectors(client, monkeypatch):
    monkeypatch.setattr(RAGPipeline, "semantic_embedding", AsyncMock(return_value=None))
    assert client.post("/api/v1/search/embed", json={"text": "Rent dispute"}).status_code == 503
