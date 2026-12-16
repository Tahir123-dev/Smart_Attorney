"""Preprocess and chunk downloaded PK, IN, and UK legal datasets into JSONL.

Input:
  - data/raw_corpus/pk_statutes/pakistan_laws.json
  - data/raw_corpus/in_judgments/in_judgments.json
  - data/raw_corpus/uk_judgments/uksc_judgments.json

Output:
  - data/processed/corpus_chunks.jsonl

Each line conforms to `backend/app/models/corpus.py` (`LegalCorpusChunk`):
  {
    "jurisdiction": "PK" | "IN" | "UK",
    "doc_type": "STATUTE" | "JUDGMENT",
    "citation": "...",        # <= 255 chars
    "title": "...",           # <= 500 chars
    "content": "...",
    "metadata": { ... }
  }
"""

from __future__ import annotations

import hashlib
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parent.parent
RAW_DIR = ROOT_DIR / "data" / "raw_corpus"
OUT_FILE = ROOT_DIR / "data" / "processed" / "corpus_chunks.jsonl"

# Add backend to sys.path so we can include DEFAULT_CORPUS_SEED landmark entries
sys.path.insert(0, str(ROOT_DIR / "backend"))
try:
    from app.services.corpus_seeder import DEFAULT_CORPUS_SEED
except Exception:
    DEFAULT_CORPUS_SEED = []

CHUNK_CHARS = 1800   # ~450 tokens
OVERLAP_CHARS = 220  # ~55 tokens
MIN_CHUNK_CHARS = 180

# Core Pakistani statutes matched STRICTLY against the normalized document title
# (squashed to lowercase letters only, before CONTENTS/SECTIONS).
# Tuple: (canonical_name, required_squashed_substring, excluded_squashed_substrings, max_chunks, prefer_largest)
CORE_PK_STATUTES: list[tuple[str, str, tuple[str, ...], int]] = [
    ("Constitution of Pakistan 1973", "constitutionoftheislamicrepublicofpakistan", ("amendment", "order", "medical", "universit", "commission", "localgovernment"), 140),
    ("Pakistan Penal Code 1860", "thepakistanpenalcode", ("amendment",), 140),
    ("Code of Civil Procedure 1908", "codeofcivilprocedure", ("amendment", "federallaws"), 120),
    ("Code of Criminal Procedure 1898", "codeofcriminalprocedure", ("amendment",), 120),
    ("Qanun-e-Shahadat Order 1984", "qanuneshahadat", ("amendment",), 80),
    ("Contract Act 1872", "thecontractact", ("amendment",), 80),
    ("Specific Relief Act 1877", "thespecificreliefact", ("amendment",), 65),
    ("Transfer of Property Act 1882", "thetransferofpropertyact", ("amendment",), 65),
    ("Limitation Act 1908", "thelimitationact", ("debtlimitation", "professionstax", "amendment"), 55),
    ("Family Courts Act 1964", "familycourtsact", ("amendment",), 50),
    ("Muslim Family Laws Ordinance 1961", "muslimfamilylawsordinance", ("amendment",), 35),
    ("Guardians and Wards Act 1890", "guardiansandwardsact", ("amendment",), 45),
    ("Arbitration Act 1940", "thearbitrationact", ("amendment",), 45),
    ("Negotiable Instruments Act 1881", "negotiableinstrumentsact", ("amendment",), 50),
    ("Anti-Terrorism Act 1997", "antiterrorismact", ("amendment",), 55),
    ("Prevention of Electronic Crimes Act 2016", "preventionofelectroniccrimesact", ("amendment",), 50),
    ("Sale of Goods Act 1930", "thesaleofgoodsact", ("amendment",), 40),
    ("Partnership Act 1932", "thepartnershipact", ("amendment",), 40),
    ("Trusts Act 1882", "thetrustsact", ("charitable", "amendment"), 40),
    ("Succession Act 1925", "thesuccessionact", ("amendment",), 45),
    ("Registration Act 1908", "theregistrationact", ("societies", "births", "amendment"), 40),
    ("Islamabad Rent Restriction Ordinance 2001", "islamabadrentrestrictionordinance", ("amendment",), 35),
    ("Juvenile Justice System Act 2018", "juvenilejusticesystemact", ("amendment",), 30),
    ("Defamation Ordinance 2002", "thedefamationordinance", ("amendment",), 25),
    ("Financial Institutions (Recovery of Finances) Ordinance 2001", "recoveryoffinancesordinance", ("amendment",), 40),
    ("Islamabad Consumers Protection Act 1995", "consumersprotectionact", ("amendment",), 25),
    ("Banking Companies Ordinance 1962", "bankingcompaniesordinance", ("amendment",), 40),
    ("Court Fees Act 1870", "thecourtfeesact", ("amendment",), 30),
]


def despace_pdf_line(line: str) -> str:
    """Decode Pakistan Code PDFs where inter-letter spaces are ' ' and word boundaries are '\\xa0'.

    Example:
        'T H E \\xa0 C O D E \\xa0 O F \\xa0 C I V I L' -> 'THE CODE OF CIVIL'
    Only applied when a line clearly exhibits letter-spaced encoding.
    """
    if " " not in line and "\xa0" not in line:
        return line.replace("\xad", "-")

    # Count non-space tokens when splitting on ASCII space only
    stripped = line.strip(" \t")
    if not stripped:
        return ""

    # Tokenize by single ASCII space; detect letter-spaced or \xa0-word-delimited Pakistan Code PDFs
    ascii_tokens = [tok for tok in stripped.replace("\xa0", " ").split(" ") if tok]
    if len(ascii_tokens) >= 4:
        alpha_toks = [tok for tok in ascii_tokens if any(ch.isalnum() for ch in tok)]
        alpha_tokens = len(alpha_toks)
        single_char_count = sum(1 for tok in alpha_toks if len(tok) == 1)
        avg_tok_len = (sum(len(tok) for tok in alpha_toks) / alpha_tokens) if alpha_tokens else 99.0
        nbsp_count = stripped.count("\xa0")
        is_spaced = alpha_tokens >= 4 and (
            (single_char_count / alpha_tokens) >= 0.60
            or (nbsp_count >= 2 and avg_tok_len <= 2.6)
        )
        if is_spaced:
            if nbsp_count > 0:
                decoded = re.sub(r" *\xa0 *", "\x01", stripped)
                decoded = decoded.replace(" ", "")
                decoded = decoded.replace("\x01", " ")
            else:
                decoded = re.sub(r" {2,}", "\x01", stripped)
                decoded = decoded.replace(" ", "")
                decoded = decoded.replace("\x01", " ")
            decoded = decoded.replace("\xad", "-")
            return re.sub(r"\s+", " ", decoded).strip()

    return line.replace("\xa0", " ").replace("\xad", "-")


def clean_text(text: str, is_pk_pdf: bool = False) -> str:
    """Normalize whitespace, decode letter-spaced PDFs, and strip page header noise."""
    text = text.replace("\x00", "").replace("\r\n", "\n").replace("\r", "\n")
    if is_pk_pdf:
        lines = [despace_pdf_line(ln) for ln in text.splitlines()]
        text = "\n".join(lines)
    else:
        text = text.replace("\xa0", " ").replace("\xad", "")

    # Strip page markers and JUDIS boilerplate banners
    text = re.sub(r"http://JUDIS\.NIC\.IN\s+SUPREME\s+COURT\s+OF\s+INDIA", " ", text, flags=re.IGNORECASE)
    text = re.sub(r"\bPage\s+\d+\s+of\s+\d+\b", " ", text, flags=re.IGNORECASE)
    # Strip trailing underscores used as decorative rules in PK PDFs
    text = re.sub(r"_{3,}", " — ", text)
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r" *\n *", "\n", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def extract_title_header(raw_text: str) -> tuple[str, str]:
    """Return (readable_header, squashed_letters_only) strictly from lines BEFORE CONTENTS."""
    cleaned_head = clean_text(raw_text[:2500], is_pk_pdf=True)
    lines: list[str] = []
    for ln in cleaned_head.splitlines():
        ln = ln.strip()
        if not ln:
            continue
        if re.match(r"^(?:UNDER\s+REVIEW|UNDER\s+PROOF\s+READING|Updated\s+till|Last\s+Amended|s$|_{2,})", ln, re.I):
            continue
        if re.match(r"^(?:CONTENT\s*S?|ARRANGEMENT\s+OF\s+(?:SECTIONS|ARTICLES)|SECTIONS\s*:|PREAMBLE|\[?\d{1,2}(?:st|nd|rd|th)?\s+[A-Z])", ln, re.I):
            break
        if re.match(r"^(?:ACT|ORDINANCE|ORDER)\s+(?:NO\.?\s*)?[IVXLCDM\d]+\s+OF\s+\d{4}", ln, re.I) and lines:
            break
        if re.match(r"^(?:An\s+Act\s+to|An\s+Ordinance\s+to|WHEREAS\b)", ln, re.I) and lines:
            break
        lines.append(ln)
        if len(lines) >= 6:
            break
    header = re.sub(r"\s+", " ", " ".join(lines)).strip()
    squashed = re.sub(r"[^a-z]", "", header.lower())
    return header, squashed


def match_core_pk_statute(squashed_title: str) -> tuple[str, int] | None:
    """Strictly match a Pakistani statute title against CORE_PK_STATUTES."""
    if not squashed_title or len(squashed_title) < 10:
        return None
    for canonical, req, excluded, limit in CORE_PK_STATUTES:
        if req in squashed_title:
            if any(ex in squashed_title for ex in excluded):
                continue
            return canonical, limit
    return None


def _snap_start_boundary(text: str, target: int, min_start: int, max_start: int) -> int:
    """Snap overlap start index to a clean sentence or word boundary (never mid-word)."""
    target = max(min_start, min(target, max_start))
    if target <= 0:
        return 0
    # Prefer a newline or sentence ending near target (within [target - 60, max_start])
    window_lo = max(min_start, target - 40)
    window_hi = min(len(text), max_start)
    for m in re.finditer(r"(?:\n\s*|(?<=[.!?])\s+)(?=[A-Z0-9(\[\"'])", text[window_lo:window_hi]):
        cand = window_lo + m.end()
        if cand >= min_start:
            return cand
    # Otherwise snap forward to the next word start (avoiding mid-word cuts)
    if target < len(text) and not text[target - 1].isspace():
        ws = re.search(r"\s+\S", text[target:window_hi])
        if ws:
            return target + ws.end() - 1
    while target < len(text) and text[target].isspace():
        target += 1
    return target


def split_with_overlap(
    text: str,
    max_chars: int = CHUNK_CHARS,
    overlap: int = OVERLAP_CHARS,
) -> list[str]:
    """Split text into strictly bounded overlapping chunks on clean sentence/word boundaries."""
    text = text.strip()
    if len(text) < MIN_CHUNK_CHARS:
        return []
    if len(text) <= max_chars:
        return [text]

    chunks: list[str] = []
    start = 0
    n = len(text)
    while start < n:
        end = min(start + max_chars, n)
        if end < n:
            search_lo = start + int(max_chars * 0.55)
            para_break = text.rfind("\n\n", search_lo, end)
            line_break = text.rfind("\n", search_lo, end)
            sent_break = text.rfind(". ", search_lo, end)
            space_break = text.rfind(" ", search_lo, end)
            if para_break != -1:
                end = para_break
            elif sent_break != -1:
                end = sent_break + 1
            elif line_break != -1:
                end = line_break
            elif space_break != -1:
                end = space_break
        piece = text[start:end].strip()
        if len(piece) >= MIN_CHUNK_CHARS:
            chunks.append(piece)
        if end >= n:
            break
        raw_next = max(end - overlap, start + 1)
        next_start = _snap_start_boundary(text, raw_next, min_start=start + max(1, max_chars // 3), max_start=end)
        if next_start <= start:
            next_start = end
        start = next_start
    return chunks


def find_statute_body_start(cleaned: str) -> int:
    """Locate the start of the actual enacting body, skipping the Table of Contents."""
    n = len(cleaned)
    # Check if there is a CONTENTS / ARRANGEMENT block near the top
    toc_m = re.search(r"\b(?:C\s*O\s*N\s*T\s*E\s*N\s*T\s*S?|ARRANGEMENT\s+OF\s+(?:SECTIONS|ARTICLES))\b", cleaned[:4000], re.I)
    if not toc_m:
        return 0

    # Search in the first 35% of the document (at most 140k chars for huge acts like CPC/CrPC)
    search_end = min(n, max(20000, int(n * 0.35)), 140000)
    region = cleaned[toc_m.end() : search_end]

    # 1. Strongest marker: enacting preamble ("An Act to...", "WHEREAS...", "BE it enacted...")
    for pat in (
        r"(?:^|\n)\s*An\s+(?:Act|Ordinance|Order)\s+to\b",
        r"(?:^|\n)\s*(?:\[?In\s+the\s+name\s+of\s+Allah|WHEREAS\s+sovereignty)",
        r"(?:^|\n)\s*WHEREAS\s+it\s+is\s+expedient\b",
        r"(?:^|\n)\s*BE\s+it\s+enacted\b",
        r"(?:^|\n)\s*Preamble\s*\.",
        r"(?:^|\n)\s*ACT\s+NO\.?\s*[IVXLCDM]+\s+OF\s+\d{4}",
    ):
        m = re.search(pat, region, re.I)
        if m:
            return toc_m.end() + m.start()

    # 2. Fallback: look for the SECOND occurrence of "1.Short title" / "1. Short title" (first is TOC, second is body)
    sec1 = list(re.finditer(r"(?:^|\n)\s*1\.\s*(?:Short\s*title|Title|The\s+Republic)", region, re.I))
    if len(sec1) >= 2:
        return toc_m.end() + sec1[-1].start()
    if len(sec1) == 1:
        return toc_m.end() + sec1[0].start()
    return 0


def is_toc_or_noise_chunk(text: str) -> bool:
    """Reject chunks that are predominantly Table-of-Contents listings or footnote/schedule noise."""
    head = text[:260].upper()
    if re.search(r"\bC\s*O\s*N\s*T\s*E\s*N\s*T\s*S\b", head) and re.search(r"\bS\s*E\s*C\s*T\s*I\s*O\s*N\s*S?\b", head):
        return True
    if "ARRANGEMENT OF SECTIONS" in head or "ARRANGEMENT OF ARTICLES" in head:
        return True

    lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
    if not lines:
        return True

    # Count short TOC-style lines ("12. Power of court to issue summons." or "12.Power of court.")
    toc_lines = sum(
        1 for ln in lines
        if re.match(r"^(?:\d{1,3}[A-Z]?\.\s*[^\n]{3,95}\.?\s*|(?:CHAPTER|PART)\s+[IVXLCDM\d]+\b[^\n]{0,60})$", ln)
        and "—" not in ln
        and "__" not in ln
        and " shall " not in ln.lower()
        and " may " not in ln.lower()
    )
    if len(lines) >= 6 and (toc_lines / len(lines)) >= 0.55:
        return True
    if text.count(".....") >= 3 or text.count(". . .") >= 4:
        return True

    # Reject footnote-only chunks ("1Subs. by A.O., 1949...")
    footnote_lines = sum(
        1 for ln in lines if re.match(r"^\d{1,2}\s*(?:Subs|Ins|Omitted|Added|Rep|Amended|For|See)\.", ln)
    )
    if len(lines) >= 4 and (footnote_lines / len(lines)) >= 0.65:
        return True

    return False


def chunk_pk_statute(cleaned: str, canonical_name: str, max_chunks: int) -> list[tuple[str, str]]:
    """Split a cleaned Pakistani statute into strictly bounded section/article chunks."""
    body_start = find_statute_body_start(cleaned)
    body = cleaned[body_start:] if body_start < len(cleaned) - 500 else cleaned

    unit = "Article" if ("Constitution" in canonical_name or "Shahadat" in canonical_name) else "Section"

    # Stop before massive repetitive trailing Schedules (keep first 200k chars of body at most)
    sched_m = re.search(r"\n\s*(?:THE\s+FIRST\s+SCHEDULE|FIRST\s+SCHEDULE|SCHEDULE\s+I)\s*\n", body[15000:], re.I)
    if sched_m:
        body = body[: 15000 + sched_m.start()]

    sec_splits = re.split(r"(?=\n\s*\d{1,3}[A-Z]?\.\s+[A-Z])", body)
    results: list[tuple[str, str]] = []

    def _emit_text(label: str, txt: str) -> None:
        if len(results) >= max_chunks:
            return
        txt = txt.strip()
        if len(txt) < MIN_CHUNK_CHARS or is_toc_or_noise_chunk(txt):
            return
        if len(txt) <= CHUNK_CHARS:
            results.append((label, txt))
        else:
            # Always sub-split oversized sections so NO chunk exceeds CHUNK_CHARS
            sub_pieces = split_with_overlap(txt, max_chars=CHUNK_CHARS, overlap=OVERLAP_CHARS)
            for si, sp in enumerate(sub_pieces, start=1):
                if len(results) >= max_chunks:
                    break
                if not is_toc_or_noise_chunk(sp):
                    if len(sub_pieces) > 1 and not label.startswith("Part "):
                        sub_label = f"{label} (Part {si})"
                    elif label.startswith("Part ") and len(sub_pieces) > 1:
                        sub_label = f"Preamble (Part {si})"
                    else:
                        sub_label = label
                    results.append((sub_label, sp))

    if len(sec_splits) >= 8:
        buffer = ""
        first_sec = ""
        last_sec = ""
        for part in sec_splits:
            part = part.strip()
            if len(part) < 40:
                continue
            sec_m = re.match(r"^(\d{1,3}[A-Z]?)\.", part)
            sec_num = sec_m.group(1) if sec_m else ""

            # If this single section exceeds CHUNK_CHARS, flush buffer and emit it sub-split
            if len(part) > CHUNK_CHARS:
                if buffer:
                    lbl = f"{unit} {first_sec}" + (f"–{last_sec}" if last_sec and last_sec != first_sec else "") if first_sec else f"Part {len(results) + 1}"
                    _emit_text(lbl, buffer)
                    buffer, first_sec, last_sec = "", "", ""
                lbl = f"{unit} {sec_num}" if sec_num else f"Part {len(results) + 1}"
                _emit_text(lbl, part)
                continue

            if buffer and len(buffer) + len(part) + 2 > CHUNK_CHARS:
                lbl = f"{unit} {first_sec}" + (f"–{last_sec}" if last_sec and last_sec != first_sec else "") if first_sec else f"Part {len(results) + 1}"
                _emit_text(lbl, buffer)
                buffer = part
                first_sec = sec_num
                last_sec = sec_num
            else:
                if not buffer:
                    first_sec = sec_num
                last_sec = sec_num or last_sec
                buffer = f"{buffer}\n\n{part}".strip() if buffer else part

            if len(results) >= max_chunks:
                break

        if buffer and len(results) < max_chunks:
            lbl = f"{unit} {first_sec}" + (f"–{last_sec}" if last_sec and last_sec != first_sec else "") if first_sec else f"Part {len(results) + 1}"
            _emit_text(lbl, buffer)
    else:
        for idx, piece in enumerate(split_with_overlap(body, CHUNK_CHARS, OVERLAP_CHARS)[:max_chunks], start=1):
            if not is_toc_or_noise_chunk(piece):
                results.append((f"Part {idx}", piece))

    return results[:max_chunks]


def build_pk_chunks() -> list[dict[str, Any]]:
    """Build strictly matched, cleanly decoded PK statute chunks from pakistan_laws.json."""
    pk_file = RAW_DIR / "pk_statutes" / "pakistan_laws.json"
    if not pk_file.exists():
        print(f"[PK] Skipping — {pk_file} not found.")
        return []

    raw = json.loads(pk_file.read_text(encoding="utf-8"))
    records: list[dict[str, Any]] = (
        raw[0]["records"] if isinstance(raw, list) and raw and isinstance(raw[0], dict) and "records" in raw[0] else raw
    )

    # Pick the single best (largest, non-duplicate) primary PDF per canonical statute
    best_by_statute: dict[str, tuple[int, dict[str, Any]]] = {}
    for rec in records:
        raw_text = str(rec.get("text") or rec.get("content") or "")
        if len(raw_text) < 500:
            continue
        _, squashed = extract_title_header(raw_text)
        matched = match_core_pk_statute(squashed)
        if not matched:
            continue
        canonical, limit = matched
        prev = best_by_statute.get(canonical)
        if prev is None or len(raw_text) > len(str(prev[1].get("text") or "")):
            best_by_statute[canonical] = (limit, rec)

    chunks: list[dict[str, Any]] = []
    print(f"[PK] Strictly matched {len(best_by_statute)}/{len(CORE_PK_STATUTES)} core Pakistani statutes:")
    for canonical, _, _, _ in CORE_PK_STATUTES:
        entry = best_by_statute.get(canonical)
        if not entry:
            print(f"     - {canonical}: NOT FOUND")
            continue
        limit, rec = entry
        cleaned = clean_text(str(rec.get("text") or ""), is_pk_pdf=True)
        sec_chunks = chunk_pk_statute(cleaned, canonical, max_chunks=limit)
        for idx, (sec_ref, chunk_text) in enumerate(sec_chunks):
            chunks.append({
                "jurisdiction": "PK",
                "doc_type": "STATUTE",
                "citation": f"{canonical}, {sec_ref}"[:255],
                "title": f"{canonical} - {sec_ref}"[:500],
                "content": chunk_text,
                "metadata": {
                    "act": canonical,
                    "section_ref": sec_ref,
                    "source_file": rec.get("file_name", ""),
                    "chunk_index": idx,
                },
            })
        print(f"     - {canonical}: {len(sec_chunks)} chunks (src={rec.get('file_name', '')[:20]})")

    print(f"[PK] Total PK statute chunks: {len(chunks)}")
    return chunks


def build_in_chunks(max_total: int = 350, max_per_case: int = 8) -> list[dict[str, Any]]:
    """Group pre-chunked IN judgment rows by `metadata.source`, propagate real citation, and re-chunk."""
    in_file = RAW_DIR / "in_judgments" / "in_judgments.json"
    if not in_file.exists():
        print(f"[IN] Skipping — {in_file} not found.")
        return []

    records = json.loads(in_file.read_text(encoding="utf-8"))
    by_source: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for rec in records:
        meta = rec.get("metadata") or {}
        src = str(meta.get("source") or f"doc_{rec.get('id', 0)}")
        by_source[src].append(rec)

    chunks: list[dict[str, Any]] = []
    cases_used = 0

    for src, items in by_source.items():
        if len(chunks) >= max_total:
            break
        items.sort(key=lambda x: int((x.get("metadata") or {}).get("chunk_index", 0)))
        merged_raw = "\n".join(str(x.get("text") or x.get("content") or "") for x in items)
        header_block = merged_raw[:2500]

        pet_m = re.search(r"PETITIONER:\s*\n([^\n]+)", header_block, re.IGNORECASE)
        resp_m = re.search(r"RESPONDENT:\s*\n([^\n]+)", header_block, re.IGNORECASE)
        cite_m = re.search(r"CITATION:\s*\n([^\n]+)", header_block, re.IGNORECASE)
        date_m = re.search(r"DATE OF JUDGMENT:\s*\n([^\n]+)", header_block, re.IGNORECASE)

        raw_cite = re.sub(r"\s+", " ", cite_m.group(1)).strip() if cite_m else ""
        air_m = re.search(
            r"(\d{4}\s+AIR\s+\d+|AIR\s+\d{4}\s+SC\s+\d+|\d{4}\s+SCR\s+\d+|\d{4}\s+SCC\s+\d+)",
            raw_cite,
        )
        # Skip incomplete tail fragments that lack a verifiable citation & party header
        if not air_m and not (pet_m and resp_m):
            continue

        pet = re.sub(r"\s+", " ", pet_m.group(1)).strip(" .").title() if pet_m else "Petitioner"
        resp = re.sub(r"\s+", " ", resp_m.group(1)).strip(" .").title() if resp_m else "Respondent"
        citation = air_m.group(1) if air_m else (raw_cite[:100] or f"SCI ({date_m.group(1).strip() if date_m else Path(src).stem})")
        title = f"Supreme Court of India - {pet} v. {resp}"[:500]

        cleaned = clean_text(merged_raw, is_pk_pdf=False)
        # Collapse OCR mid-line hyphenation & single newlines inside JUDIS prose
        cleaned = re.sub(r"-\n([a-z])", r"\1", cleaned)
        cleaned = re.sub(r"(?<!\n)\n(?!\n)", " ", cleaned)
        cleaned = re.sub(r" {2,}", " ", cleaned).strip()

        pieces = split_with_overlap(cleaned, max_chars=CHUNK_CHARS, overlap=OVERLAP_CHARS)[:max_per_case]
        if not pieces:
            continue

        cases_used += 1
        for idx, piece in enumerate(pieces):
            if len(chunks) >= max_total:
                break
            chunks.append({
                "jurisdiction": "IN",
                "doc_type": "JUDGMENT",
                "citation": citation[:255],
                "title": title,
                "content": piece,
                "metadata": {
                    "court": "Supreme Court of India",
                    "authority_type": "Persuasive",
                    "judgment_date": date_m.group(1).strip() if date_m else "",
                    "source_file": src,
                    "chunk_index": idx,
                },
            })

    print(f"[IN] Total Indian judgment chunks: {len(chunks)} (across {cases_used} distinct verified cases)")
    return chunks


def build_uk_chunks(max_total: int = 350, max_per_case: int = 6) -> list[dict[str, Any]]:
    """Build UK Supreme Court judgment chunks from uksc_judgments.json."""
    uk_file = RAW_DIR / "uk_judgments" / "uksc_judgments.json"
    if not uk_file.exists():
        print(f"[UK] Skipping — {uk_file} not found.")
        return []

    records = json.loads(uk_file.read_text(encoding="utf-8"))
    chunks: list[dict[str, Any]] = []
    cases_used = 0

    for rec in records:
        if len(chunks) >= max_total:
            break
        raw_text = str(rec.get("content") or "")
        cleaned = clean_text(raw_text, is_pk_pdf=False)
        if len(cleaned) < 300:
            continue

        citation = str(rec.get("citation") or "").strip()[:255]
        if not citation:
            continue
        title = f"UK Supreme Court - {str(rec.get('title') or citation).strip()}"[:500]

        pieces = split_with_overlap(cleaned, max_chars=CHUNK_CHARS, overlap=OVERLAP_CHARS)[:max_per_case]
        if not pieces:
            continue

        cases_used += 1
        for idx, piece in enumerate(pieces):
            if len(chunks) >= max_total:
                break
            chunks.append({
                "jurisdiction": "UK",
                "doc_type": "JUDGMENT",
                "citation": citation,
                "title": title,
                "content": piece,
                "metadata": {
                    "court": "Supreme Court of the United Kingdom",
                    "authority_type": "Persuasive",
                    "source_url": rec.get("source_url", ""),
                    "chunk_index": idx,
                },
            })

    print(f"[UK] Total UK judgment chunks: {len(chunks)} (across {cases_used} distinct cases)")
    return chunks


def main() -> None:
    OUT_FILE.parent.mkdir(parents=True, exist_ok=True)
    all_chunks: list[dict[str, Any]] = []

    # 1. Always preserve the 10 curated landmark entries first
    for item in DEFAULT_CORPUS_SEED:
        meta = dict(item.get("metadata_") or {})
        meta.setdefault("chunk_index", 0)
        meta["curated_seed"] = True
        all_chunks.append({
            "jurisdiction": item["jurisdiction"],
            "doc_type": item["doc_type"],
            "citation": item["citation"][:255],
            "title": item["title"][:500],
            "content": item["content"].strip(),
            "metadata": meta,
        })

    # 2. Add strictly verified, cleanly chunked corpora
    all_chunks.extend(build_pk_chunks())
    all_chunks.extend(build_in_chunks(max_total=350, max_per_case=8))
    all_chunks.extend(build_uk_chunks(max_total=350, max_per_case=6))

    # 3. Deduplicate by BOTH (jurisdiction, citation, chunk_index) AND normalized content hash
    seen_keys: set[tuple[str, str, int]] = set()
    seen_hashes: set[str] = set()
    unique_chunks: list[dict[str, Any]] = []
    for ch in all_chunks:
        key = (ch["jurisdiction"], ch["citation"], int(ch["metadata"].get("chunk_index", 0)))
        norm_hash = hashlib.sha256(re.sub(r"\s+", " ", ch["content"]).strip().lower().encode("utf-8")).hexdigest()
        if key in seen_keys or norm_hash in seen_hashes:
            continue
        seen_keys.add(key)
        seen_hashes.add(norm_hash)
        unique_chunks.append(ch)

    with OUT_FILE.open("w", encoding="utf-8") as f:
        for ch in unique_chunks:
            f.write(json.dumps(ch, ensure_ascii=False) + "\n")

    counts = Counter((c["jurisdiction"], c["doc_type"]) for c in unique_chunks)
    max_len = max((len(c["content"]) for c in unique_chunks), default=0)
    print(f"\n=== Built {len(unique_chunks)} chunks (max_len={max_len}) -> {OUT_FILE} ===")
    for (jur, dtype), cnt in sorted(counts.items()):
        print(f"  {jur} / {dtype}: {cnt}")


if __name__ == "__main__":
    main()
