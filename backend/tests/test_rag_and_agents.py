from __future__ import annotations

import pytest

from app.services.agent_system import AgentState, LegalAgentSystem
from app.services.rag_pipeline import RAGPipeline, ScoredChunk


@pytest.mark.asyncio
async def test_rag_deterministic_embedding_dimension_and_stability() -> None:
    rag = RAGPipeline()
    vec1 = await rag.embed_text("Temporary injunction Order XXXIX CPC")
    vec2 = await rag.embed_text("Temporary injunction Order XXXIX CPC")

    assert len(vec1) == 1536
    assert vec1 == vec2


def test_rag_rrf_prioritizes_pakistani_binding_authority() -> None:
    rag = RAGPipeline()
    uk_hit = ScoredChunk(
        id="uk-1",
        citation="[1975] AC 396",
        title="UK Case",
        content="Persuasive authority",
        score=0.9,
        jurisdiction="UK",
        doc_type="JUDGMENT",
    )
    pk_hit = ScoredChunk(
        id="pk-1",
        citation="PLD 2021 SC 456",
        title="SC Pakistan",
        content="Binding authority",
        score=0.9,
        jurisdiction="PK",
        doc_type="JUDGMENT",
    )

    fused = rag._reciprocal_rank_fusion([uk_hit, pk_hit], [pk_hit, uk_hit])
    assert fused[0].id == "pk-1"
    assert fused[0].score > fused[1].score


def test_rag_or_tsquery_strips_stopwords_and_punctuation() -> None:
    rag = RAGPipeline()
    expr = rag._build_or_tsquery("What is the punishment for cheating under Section 420 P.P.C.?")
    assert " | " in expr
    assert "cheating" in expr
    assert "420" in expr
    assert "what" not in expr.split(" | ")
    assert "the" not in expr.split(" | ")


@pytest.mark.asyncio
async def test_agent_system_critic_quarantines_unverified_citations() -> None:
    class StubRAG:
        async def search(self, query: str, top_k: int = 4):
            return [
                {
                    "id": "1",
                    "citation": "PLD 2021 SC 456",
                    "title": "Tariq Mehmood v. Federation",
                    "content": "Three ingredients for temporary injunction.",
                    "score": 0.04,
                    "jurisdiction": "PK",
                    "doc_type": "JUDGMENT",
                }
            ]

    agent_system = LegalAgentSystem(rag_pipeline=StubRAG())

    state: AgentState = {
        "raw_text": "Suit for declaration and injunction.",
        "extracted_entities": {
            "court_name": "Lahore High Court",
            "jurisdiction_city": "Lahore",
            "petitioners": ["Ali"],
            "respondents": ["State"],
            "invoked_statutes": ["Code of Civil Procedure 1908"],
            "statutory_provisions": ["Order XXXIX Rule 1"],
        },
        "document_sections": [],
        "search_queries": [],
        "retrieved_precedents": [{"citation": "PLD 2021 SC 456", "jurisdiction": "PK"}],
        "case_analysis": "",
        "draft_report": "Valid cite PLD 2021 SC 456 and fake cite 2099 SCMR 9999.",
        "citation_errors": [],
        "retry_count": 1,
        "is_verified": False,
        "error": None,
    }

    checked = await agent_system._critic_agent(state)
    assert checked["is_verified"] is False
    assert "2099 SCMR 9999" in checked["citation_errors"]
    assert "[Citation Removed - Unverified]" in checked["draft_report"]
    assert "PLD 2021 SC 456" in checked["draft_report"]


@pytest.mark.asyncio
async def test_agent_system_end_to_end_deterministic_run() -> None:
    class StubRAG:
        async def search(self, query: str, top_k: int = 4):
            return [
                {
                    "id": "1",
                    "citation": "2023 SCMR 1234",
                    "title": "Muhammad Aslam v. State",
                    "content": "Bail under Section 497 CrPC.",
                    "score": 0.05,
                    "jurisdiction": "PK",
                    "doc_type": "JUDGMENT",
                }
            ]

    system = LegalAgentSystem(rag_pipeline=StubRAG())
    final_state = await system.run(
        {
            "raw_text": "Bail application under Section 497 CrPC.",
            "extracted_entities": {
                "court_name": "Lahore High Court",
                "jurisdiction_city": "Lahore",
                "petitioners": ["Aslam"],
                "respondents": ["State"],
                "invoked_statutes": ["Code of Criminal Procedure 1898"],
                "statutory_provisions": ["Section 497"],
            },
            "document_sections": [],
            "search_queries": [],
            "retrieved_precedents": [],
            "case_analysis": "",
            "draft_report": "",
            "citation_errors": [],
            "retry_count": 0,
            "is_verified": False,
            "error": None,
        }
    )

    assert final_state["is_verified"] is True
    assert "Legal Analysis Report" in final_state["draft_report"]
    assert "2023 SCMR 1234" in final_state["draft_report"]
