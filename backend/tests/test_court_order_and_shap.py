from __future__ import annotations

import math

import pytest

from app.services.court_order_service import CourtOrderService
from app.services.explainability_service import ExplainabilityService


class StubRAGForServices:
    async def search(self, query: str, top_k: int = 5):
        return [
            {
                "id": "c1",
                "citation": "PLD 2021 SC 456",
                "title": "Supreme Court - Injunction Ingredients",
                "content": "Strong prima facie case, balance of convenience, irreparable loss.",
                "score": 0.05,
                "jurisdiction": "PK",
                "doc_type": "JUDGMENT",
            },
            {
                "id": "c2",
                "citation": "2022 CLC 789",
                "title": "Show Cause Due Process",
                "content": "Fair hearing required under Article 10-A.",
                "score": 0.04,
                "jurisdiction": "PK",
                "doc_type": "JUDGMENT",
            },
        ]


@pytest.mark.asyncio
async def test_court_order_classification_generation_and_docx() -> None:
    service = CourtOrderService(rag_pipeline=StubRAGForServices())

    order_text = """
    IN THE LAHORE HIGH COURT, LAHORE
    W.P. No. 4567 of 2026
    Tariq Builders VERSUS Ahmad Khan
    INTERIM INJUNCTION / STAY ORDER under Order XXXIX Rule 1 C.P.C.
    Respondent is directed to submit written reply within 14 days.
    """

    reply = await service.generate_reply(
        order_text=order_text,
        respondent_name="Ahmad Khan",
        respondent_cnic="35201-1234567-1",
        counsel_name="Barrister Bilal, Advocate High Court",
    )

    assert reply.order_type == "INTERIM_INJUNCTION"
    assert "Order XXXIX" in service.classify_order(order_text)[1]
    assert "Order XXXIX" not in reply.applicable_procedure
    assert "Citation Removed" in reply.applicable_procedure
    assert reply.response_deadline == "14 days"
    # This fixture contains no source for the procedural provisions in the
    # template. The case citation alone cannot verify the whole draft.
    assert reply.verified is False
    assert reply.citation_warnings
    assert "WRITTEN REPLY" in reply.draft_reply_md
    assert "Ahmad Khan" in reply.draft_reply_md
    assert "DISCLAIMER" in reply.disclaimer

    docx_bytes = service.export_docx(reply)
    assert docx_bytes[:4] == b"PK\x03\x04"
    assert len(docx_bytes) > 1000
    from io import BytesIO
    from docx import Document
    assert "Order XXXIX Rules 1, 2 & 4" not in "\n".join(p.text for p in Document(BytesIO(docx_bytes)).paragraphs)


def test_court_order_critic_strips_hallucinated_citations() -> None:
    service = CourtOrderService(rag_pipeline=StubRAGForServices())
    verified, warnings, cleaned = service._verify_citations(
        "Relies on PLD 2021 SC 456 and bogus 2099 SCMR 1111.",
        [{"citation": "PLD 2021 SC 456", "content": "Valid case"}],
    )
    assert verified is False
    assert len(warnings) == 1
    assert "2099 SCMR 1111" in warnings[0]
    assert "2099 SCMR 1111" not in cleaned
    assert "PLD 2021 SC 456" in cleaned
    assert "[Citation Removed - Unverified]" in cleaned


@pytest.mark.asyncio
async def test_explainability_xgboost_shap_exact_attribution() -> None:
    service = ExplainabilityService(rag_pipeline=StubRAGForServices())

    strong_case = await service.explain_case(
        text=(
            "IN THE SUPREME COURT OF PAKISTAN\n"
            "Civil Appeal No. 101 of 2026\n"
            "Petition for temporary injunction under Order XXXIX Rule 1 CPC and Section 42 Specific Relief Act 1877. "
            "Claim amount Rs. 5,000,000 dated 12/02/2026 in Islamabad. Prima facie irreparable loss."
        ),
        chunk_count=4,
    )

    assert 0.0 <= strong_case.predicted_probability <= 100.0
    assert strong_case.risk_band in {"High signal count", "Moderate", "Low signal count"}
    assert "synthetic" in strong_case.disclaimer
    assert len(strong_case.top_contributions) == 5
    assert len(strong_case.all_contributions) == 8

    # Exact Shapley additive property: base_value + sum(shap_values) == log-odds(predicted_prob)
    shap_sum = sum(c["shap_value"] for c in strong_case.all_contributions)
    expected_prob = 1.0 / (1.0 + math.exp(-(strong_case.base_value + shap_sum))) * 100.0
    assert strong_case.predicted_probability == pytest.approx(expected_prob, abs=0.4)
    assert "DISCLAIMER" in strong_case.disclaimer

    # Override test: weak features should yield lower probability than strong features
    weak_case = await service.explain_case(
        text="Short note",
        overrides={
            "statutory_alignment": 0.1,
            "precedent_support": 0.1,
            "documentary_evidence": 0.1,
            "procedural_compliance": 0.1,
            "limitation_timeliness": 0.1,
            "jurisdiction_clarity": 0.1,
            "financial_substantiation": 0.1,
            "interim_urgency": 0.1,
        },
    )
    assert strong_case.predicted_probability > weak_case.predicted_probability
