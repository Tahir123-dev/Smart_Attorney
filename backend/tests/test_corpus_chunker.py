"""Unit and quality tests for the legal corpus chunker (`scripts/build_corpus_jsonl.py`)."""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

import pytest

ROOT_DIR = Path(__file__).resolve().parent.parent.parent
SCRIPTS_DIR = ROOT_DIR / "scripts"
CORPUS_JSONL = ROOT_DIR / "data" / "processed" / "corpus_chunks.jsonl"

if SCRIPTS_DIR.is_dir():
    sys.path.insert(0, str(SCRIPTS_DIR))


@pytest.mark.skipif(not (SCRIPTS_DIR / "build_corpus_jsonl.py").is_file(), reason="scripts/ not mounted")
def test_despace_pdf_line_decodes_cpc_and_crpc_encoding() -> None:
    import build_corpus_jsonl as bc

    cpc_line = "T H E \xa0 C O D E \xa0 O F \xa0 C I V I L \xa0 P R O C E D U R E , \xa0 1 9 0 8"
    assert bc.despace_pdf_line(cpc_line) == "THE CODE OF CIVIL PROCEDURE, 1908"

    crpc_line = "4.\xa0 D e f i n i ti on s .\xad(1)\xa0 In\xa0 t hi s \xa0 Code \xa0 t he \xa0 fol l ow i ng \xa0 w ords"
    assert bc.despace_pdf_line(crpc_line) == "4. Definitions.-(1) In this Code the following words"

    # Normal prose containing an occasional non-breaking space must NOT be squashed
    normal = "The petitioner entered into an\xa0agreement on 14 March 2025 in Lahore."
    assert bc.despace_pdf_line(normal) == "The petitioner entered into an agreement on 14 March 2025 in Lahore."


@pytest.mark.skipif(not (SCRIPTS_DIR / "build_corpus_jsonl.py").is_file(), reason="scripts/ not mounted")
def test_strict_pk_title_matching_rejects_unrelated_acts() -> None:
    import build_corpus_jsonl as bc

    _, sq_fiscal = bc.extract_title_header("THE FISCAL RESPONSIBILITY AND DEBT LIMITATION ACT, 2005\nCONTENTS")
    assert bc.match_core_pk_statute(sq_fiscal) is None

    _, sq_lim = bc.extract_title_header("THE LIMITATION ACT, 1908\nCONTENTS")
    assert bc.match_core_pk_statute(sq_lim)[0] == "Limitation Act 1908"

    _, sq_trafficking = bc.extract_title_header(
        "THE PREVENTION OF TRAFFICKING IN PERSONS ACT, 2018\nWHEREAS Pakistan Penal Code..."
    )
    assert bc.match_core_pk_statute(sq_trafficking) is None

    _, sq_qso = bc.extract_title_header("THE QANUNESHAHADAT , 1984\nCONTENTS")
    assert bc.match_core_pk_statute(sq_qso)[0] == "Qanun-e-Shahadat Order 1984"

    _, sq_const = bc.extract_title_header("THE\nCONSTITUTION\nOF THE\nISLAMIC REPUBLIC\nOF\nPAKISTAN\nCONTENTS")
    assert bc.match_core_pk_statute(sq_const)[0] == "Constitution of Pakistan 1973"


@pytest.mark.skipif(not (SCRIPTS_DIR / "build_corpus_jsonl.py").is_file(), reason="scripts/ not mounted")
def test_split_with_overlap_enforces_bounds_and_clean_word_starts() -> None:
    import build_corpus_jsonl as bc

    text = " ".join(f"Sentence number {i} discusses Pakistani statutory interpretation clearly." for i in range(60))
    pieces = bc.split_with_overlap(text, max_chars=500, overlap=80)
    assert len(pieces) >= 4
    assert all(len(p) <= 500 for p in pieces)
    # Consecutive chunks should overlap and start cleanly on a sentence or word boundary
    assert pieces[0][-25:] in pieces[1]
    assert all(p[0].isupper() for p in pieces)


@pytest.mark.skipif(not CORPUS_JSONL.is_file(), reason="corpus_chunks.jsonl not generated")
def test_built_corpus_jsonl_quality_invariants() -> None:
    rows = [json.loads(line) for line in CORPUS_JSONL.read_text(encoding="utf-8").splitlines() if line.strip()]
    assert len(rows) >= 1000

    seen_hashes: set[str] = set()
    acts: set[str] = set()
    ocr_spaced = 0

    for r in rows:
        content = r["content"]
        assert r["jurisdiction"] in ("PK", "IN", "UK")
        assert r["doc_type"] in ("STATUTE", "JUDGMENT")
        assert 1 <= len(r["citation"]) <= 255
        assert 1 <= len(r["title"]) <= 500
        assert 150 <= len(content) <= 1800
        assert "\xa0" not in content and "\x00" not in content
        assert "administrator" not in r["citation"].lower()
        assert not r["citation"].startswith("SCI Judgment #")
        assert "Petitioner v. Respondent" not in r["title"]

        norm = re.sub(r"\s+", " ", content).strip().lower()
        assert norm not in seen_hashes
        seen_hashes.add(norm)

        if r["metadata"].get("act"):
            acts.add(r["metadata"]["act"])
        if len(re.findall(r"(?<!\w)[A-Za-z](?=\s+[A-Za-z]\b)", content[:400])) >= 20:
            ocr_spaced += 1

    # Core Pakistani statutes must all be present
    for expected in (
        "Constitution of Pakistan 1973",
        "Pakistan Penal Code 1860",
        "Code of Civil Procedure 1908",
        "Code of Criminal Procedure 1898",
        "Qanun-e-Shahadat Order 1984",
        "Contract Act 1872",
        "Specific Relief Act 1877",
        "Limitation Act 1908",
        "Family Courts Act 1964",
    ):
        assert expected in acts

    # Letter-spaced OCR artifacts should be eliminated (allow at most tiny trace)
    assert ocr_spaced <= 10, f"Found {ocr_spaced} letter-spaced OCR chunks"
