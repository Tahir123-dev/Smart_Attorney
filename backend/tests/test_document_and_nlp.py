from __future__ import annotations

import io
from pathlib import Path

import pytest
from docx import Document as DocxDocument

from app.services.document_processor import DocumentProcessor
from app.services.nlp_pipeline import NLPPipeline


SAMPLE_LEGAL_PETITION = """
IN THE LAHORE HIGH COURT, LAHORE
W.P. No. 12345 of 2025

Tariq Mehmood
VERSUS
Province of Punjab & others

BRIEF FACTS OF THE CASE:
That on 14/03/2025, the Petitioner entered into a property transaction worth PKR 2.5 Crore in Lahore.
The Respondents unlawfully threatened dispossession without due notice under Section 420 P.P.C. and
Order XXXIX Rule 1 C.P.C. read with Section 42 of the Specific Relief Act, 1877 and Article 199 of the
Constitution of Pakistan.

GROUNDS:
1. That the impugned action violates Article 10-A and settled law in 2023 SCMR 1234.

PRAYER:
It is prayed that temporary injunction be granted.
"""


@pytest.mark.asyncio
async def test_document_processor_extracts_and_chunks_docx(tmp_path: Path) -> None:
    docx_path = tmp_path / "petition.docx"
    doc = DocxDocument()
    doc.add_heading("IN THE LAHORE HIGH COURT, LAHORE", level=1)
    doc.add_paragraph(SAMPLE_LEGAL_PETITION * 3)
    doc.save(str(docx_path))

    processor = DocumentProcessor(chunk_size=120, chunk_overlap=20)
    processed = await processor.process_document(
        str(docx_path),
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    )

    assert processed.page_count >= 1
    assert processed.needs_ocr is False
    assert len(processed.chunks) >= 2
    assert "LAHORE HIGH COURT" in processed.text
    assert all(c.token_count > 0 for c in processed.chunks)


@pytest.mark.asyncio
async def test_document_processor_missing_file_raises() -> None:
    processor = DocumentProcessor()
    with pytest.raises(FileNotFoundError):
        await processor.process_document("nonexistent_file.pdf", "application/pdf")


@pytest.mark.asyncio
async def test_document_processor_pdf_and_ocr_guard(tmp_path: Path) -> None:
    try:
        import pymupdf as fitz
    except ImportError:
        import fitz

    # Text-rich PDF should not trigger needs_ocr
    text_pdf = tmp_path / "rich.pdf"
    doc = fitz.open()
    page = doc.new_page()
    page.insert_text((72, 72), SAMPLE_LEGAL_PETITION)
    doc.save(str(text_pdf))
    doc.close()

    processor = DocumentProcessor()
    rich_res = await processor.process_document(str(text_pdf), "application/pdf")
    assert rich_res.needs_ocr is False
    assert rich_res.page_count == 1
    assert "LAHORE HIGH COURT" in rich_res.text

    # Blank/scanned PDF (<50 chars per page) must trigger needs_ocr=True
    blank_pdf = tmp_path / "scanned.pdf"
    bdoc = fitz.open()
    bdoc.new_page()
    bdoc.new_page()
    bdoc.save(str(blank_pdf))
    bdoc.close()

    blank_res = await processor.process_document(str(blank_pdf), "application/pdf")
    assert blank_res.needs_ocr is True
    assert blank_res.page_count == 2


@pytest.mark.asyncio
async def test_nlp_pipeline_extracts_pakistani_legal_entities() -> None:
    nlp = NLPPipeline()
    extracted = await nlp.extract_entities(SAMPLE_LEGAL_PETITION)

    assert extracted.court_name is not None
    assert "LAHORE HIGH COURT" in extracted.court_name.upper()
    assert extracted.jurisdiction_city == "Lahore"
    assert extracted.case_number is not None
    assert "12345" in extracted.case_number
    assert any("Tariq Mehmood" in p for p in extracted.petitioners)
    assert any("Province of Punjab" in r for r in extracted.respondents)
    assert "Pakistan Penal Code 1860" in extracted.invoked_statutes
    assert "Code of Civil Procedure 1908" in extracted.invoked_statutes
    assert "Specific Relief Act 1877" in extracted.invoked_statutes
    assert "14/03/2025" in extracted.disputed_dates
    assert extracted.claim_amount_pkr == pytest.approx(25_000_000.0)


@pytest.mark.asyncio
async def test_nlp_pipeline_classifies_sections() -> None:
    nlp = NLPPipeline()
    sections = await nlp.classify_sections(SAMPLE_LEGAL_PETITION.strip())
    section_names = [s.section_type for s in sections]

    assert "CAUSE_TITLE" in section_names
    assert "FACTUAL_BACKGROUND" in section_names
    assert "LEGAL_GROUNDS" in section_names
    assert "PRAYER_RELIEF" in section_names
