from __future__ import annotations

import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import structlog

from app.config import settings
from app.utils.text_processing import count_tokens, sanitize_text

logger = structlog.get_logger(__name__)

# Fallback PyMuPDF import
try:
    import pymupdf as fitz  # PyMuPDF modern import
    _PYMUPDF_AVAILABLE = True
except ImportError:
    try:
        import fitz  # PyMuPDF legacy import
        _PYMUPDF_AVAILABLE = True
    except ImportError:
        _PYMUPDF_AVAILABLE = False

# Fallback python-docx import
try:
    import docx
    _DOCX_AVAILABLE = True
except ImportError:
    _DOCX_AVAILABLE = False


@dataclass
class TextChunk:
    """Represents a single segment of legal text ready for vector storage."""
    content: str
    index: int
    section_type: str | None
    token_count: int
    parent_metadata: dict[str, Any] = field(default_factory=dict)


@dataclass
class ExtractedText:
    """Raw extraction result from a document file."""
    full_text: str
    page_count: int
    headings: list[str] = field(default_factory=list)
    needs_ocr: bool = False
    metadata: dict[str, Any] = field(default_factory=dict)


@dataclass
class ProcessedDocument:
    """Complete document processing output."""
    text: str
    chunks: list[TextChunk]
    page_count: int
    needs_ocr: bool
    metadata: dict[str, Any] = field(default_factory=dict)


class DocumentProcessor:
    """Module 4.1: High-throughput legal document processing and chunking engine."""

    # Common Pakistani court section heading patterns (anchored to line start via re.MULTILINE)
    LEGAL_SECTION_PATTERNS = [
        r"^[ \t]*(?:#{1,3}[ \t]+)?IN\s+THE\s+COURT\s+OF[^\n]*$",
        r"^[ \t]*(?:#{1,3}[ \t]+)?IN\s+THE\s+HIGH\s+COURT[^\n]*$",
        r"^[ \t]*(?:#{1,3}[ \t]+)?IN\s+THE\s+SUPREME\s+COURT[^\n]*$",
        r"^[ \t]*(?:#{1,3}[ \t]+)?(?:BEFORE|IN)\s+THE\s+(?:HON'BLE|LEARNED)[^\n]*$",
        r"^[ \t]*(?:VERSUS|VS\.?|V/S)[ \t]*$",
        r"^[ \t]*(?:#{1,3}[ \t]+)?(?:BRIEF\s+)?FACTS(?:\s+OF\s+THE\s+CASE)?\s*:?[ \t]*$",
        r"^[ \t]*(?:#{1,3}[ \t]+)?GROUNDS(?:\s+OF\s+(?:PETITION|APPEAL))?\s*:?[ \t]*$",
        r"^[ \t]*(?:#{1,3}[ \t]+)?PRAYER(?:\s+CLAUSE)?\s*:?[ \t]*$",
        r"^[ \t]*(?:#{1,3}[ \t]+)?RELIEF\s+SOUGHT\s*:?[ \t]*$",
        r"^[ \t]*(?:#{1,3}[ \t]+)?ORDER\s+SHEET\s*:?[ \t]*$",
        r"^[ \t]*(?:#{1,3}[ \t]+)?(?:JUDGMENT|COURT\s+ORDER)\s*:?[ \t]*$",
        r"^[ \t]*(?:#{1,3}[ \t]+)?ORDER\s*:[ \t]*$",
    ]

    def __init__(
        self,
        chunk_size: int = settings.CHUNK_SIZE,
        chunk_overlap: int = settings.CHUNK_OVERLAP,
    ) -> None:
        self.chunk_size = chunk_size
        self.chunk_overlap = chunk_overlap

    async def process_document(self, file_path: str, mime_type: str) -> ProcessedDocument:
        """Main entry point to parse, clean, and chunk a document file."""
        path = Path(file_path)
        if not path.is_file():
            raise FileNotFoundError(f"File not found: {file_path}")

        logger.info("processing_document_started", file=path.name, mime=mime_type)

        if "pdf" in mime_type.lower() or path.suffix.lower() == ".pdf":
            extracted = self._extract_pdf(path)
        elif "wordprocessingml" in mime_type.lower() or path.suffix.lower() == ".docx":
            extracted = self._extract_docx(path)
        else:
            # Fallback plain text read
            with open(path, "r", encoding="utf-8", errors="ignore") as f:
                content = f.read()
            extracted = ExtractedText(full_text=content, page_count=1)

        cleaned_text = sanitize_text(extracted.full_text)
        chunks = self._chunk_legal_text(cleaned_text, extracted.headings)

        logger.info(
            "processing_document_finished",
            file=path.name,
            pages=extracted.page_count,
            chunks_count=len(chunks),
            needs_ocr=extracted.needs_ocr,
        )

        return ProcessedDocument(
            text=cleaned_text,
            chunks=chunks,
            page_count=extracted.page_count,
            needs_ocr=extracted.needs_ocr,
            metadata=extracted.metadata,
        )

    def _extract_pdf(self, path: Path) -> ExtractedText:
        """Extract text blocks using PyMuPDF (fitz) with layout preservation."""
        if not _PYMUPDF_AVAILABLE:
            logger.warning("pymupdf_not_installed_using_fallback")
            return ExtractedText(full_text=path.read_text(errors="ignore"), page_count=1)

        doc = fitz.open(str(path))
        full_text_parts: list[str] = []
        headings: list[str] = []
        low_text_pages = 0
        total_pages = len(doc)

        for page_idx in range(total_pages):
            page = doc[page_idx]
            # page.get_text("blocks") returns tuples: (x0, y0, x1, y1, text, block_no, block_type)
            blocks = page.get_text("blocks")
            page_text_pieces: list[str] = []

            for b in blocks:
                if len(b) >= 5 and b[4]:
                    block_text = b[4].strip()
                    if block_text:
                        page_text_pieces.append(block_text)
                        # Detect bold/capitalized headings
                        if len(block_text.splitlines()) == 1 and (
                            block_text.isupper() or len(block_text) < 60
                        ):
                            headings.append(block_text)

            page_str = "\n".join(page_text_pieces)
            if len(page_str.strip()) < 50:
                low_text_pages += 1

            full_text_parts.append(page_str)

        doc.close()
        combined_text = "\n\n".join(full_text_parts)
        # Flag document for OCR if more than 50% of pages have sparse/no text
        needs_ocr = (low_text_pages / max(1, total_pages)) > 0.5

        return ExtractedText(
            full_text=combined_text,
            page_count=total_pages,
            headings=headings,
            needs_ocr=needs_ocr,
            metadata={"low_text_pages": low_text_pages, "total_pages": total_pages},
        )

    def _extract_docx(self, path: Path) -> ExtractedText:
        """Extract paragraphs and tables from a DOCX file preserving heading hierarchy."""
        if not _DOCX_AVAILABLE:
            logger.warning("python_docx_not_installed")
            return ExtractedText(full_text=path.read_text(errors="ignore"), page_count=1)

        doc = docx.Document(str(path))
        text_parts: list[str] = []
        headings: list[str] = []

        for p in doc.paragraphs:
            text = p.text.strip()
            if not text:
                continue
            if p.style and p.style.name and p.style.name.startswith("Heading"):
                headings.append(text)
                text_parts.append(f"\n## {text}\n")
            else:
                text_parts.append(text)

        # Extract table text formatted as markdown tables
        for table in doc.tables:
            table_rows = []
            for row in table.rows:
                cells = [c.text.strip().replace("\n", " ") for c in row.cells]
                table_rows.append(" | ".join(cells))
            if table_rows:
                text_parts.append("\n" + "\n".join(table_rows) + "\n")

        full_text = "\n\n".join(text_parts)
        # Estimate page count roughly (~400 words per page)
        words = len(full_text.split())
        est_pages = max(1, words // 400)

        return ExtractedText(
            full_text=full_text,
            page_count=est_pages,
            headings=headings,
            needs_ocr=False,
        )

    def _tail_overlap_text(self, text: str, overlap_tokens: int) -> str:
        """Return at most `overlap_tokens` trailing tokens from `text` on a word boundary."""
        if overlap_tokens <= 0 or not text:
            return ""
        words = text.split()
        if not words:
            return ""
        # Start from at most overlap_tokens words and shrink until count_tokens fits
        take = min(len(words), overlap_tokens)
        while take > 0:
            candidate = " ".join(words[-take:])
            if count_tokens(candidate) <= overlap_tokens:
                return candidate
            take -= 1
        return ""

    def _split_large_text(self, text: str, max_tokens: int, overlap_tokens: int) -> list[str]:
        """Token-bounded sliding-window split for text blocks exceeding `max_tokens`."""
        words = text.split()
        if not words:
            return []
        max_tokens = max(1, max_tokens)
        overlap_tokens = max(0, min(overlap_tokens, max_tokens - 1))

        sub_chunks: list[str] = []
        n = len(words)
        i = 0
        while i < n:
            # Binary search for the largest end index j > i with count_tokens <= max_tokens
            lo, hi = i + 1, min(n, i + max_tokens * 2)
            best = i + 1
            while lo <= hi:
                mid = (lo + hi) // 2
                if count_tokens(" ".join(words[i:mid])) <= max_tokens:
                    best = mid
                    lo = mid + 1
                else:
                    hi = mid - 1

            piece = " ".join(words[i:best]).strip()
            if piece:
                sub_chunks.append(piece)
            if best >= n:
                break

            # Step backwards from `best` by at most `overlap_tokens` while ensuring forward progress
            next_i = best
            if overlap_tokens > 0:
                back = 1
                while best - back > i:
                    if count_tokens(" ".join(words[best - back : best])) <= overlap_tokens:
                        next_i = best - back
                        back += 1
                    else:
                        break
            i = max(next_i, i + 1)
        return sub_chunks

    def _chunk_legal_text(self, text: str, headings: list[str]) -> list[TextChunk]:
        """Hierarchical legal chunker: splits by legal section, then sub-splits large sections with token overlap."""
        if not text:
            return []

        # Step 1: Find all section boundaries using line-anchored regex (avoid mid-sentence splits)
        combined_pattern = "|".join(f"({pat})" for pat in self.LEGAL_SECTION_PATTERNS)
        splits = [m.start() for m in re.finditer(combined_pattern, text, flags=re.IGNORECASE | re.MULTILINE)]

        raw_sections: list[tuple[str, str]] = []
        if not splits:
            raw_sections = [("GENERAL", text)]
        else:
            if splits[0] > 0:
                raw_sections.append(("PREAMBLE", text[:splits[0]].strip()))
            for i, start_pos in enumerate(splits):
                end_pos = splits[i + 1] if i + 1 < len(splits) else len(text)
                sec_text = text[start_pos:end_pos].strip()
                # Guess section title from first line
                first_line = sec_text.splitlines()[0][:50].strip()
                raw_sections.append((first_line, sec_text))

        # Step 2: Split oversized sections into token-bounded chunks
        chunks: list[TextChunk] = []
        chunk_idx = 0

        for sec_name, sec_content in raw_sections:
            if not sec_content:
                continue

            sec_tokens = count_tokens(sec_content)
            if sec_tokens <= self.chunk_size:
                chunks.append(
                    TextChunk(
                        content=sec_content,
                        index=chunk_idx,
                        section_type=sec_name,
                        token_count=sec_tokens,
                        parent_metadata={"section": sec_name},
                    )
                )
                chunk_idx += 1
            else:
                # Sub-split by paragraphs with token overlap
                paragraphs = [p.strip() for p in sec_content.split("\n\n") if p.strip()]
                current_chunk_paras: list[str] = []
                current_tokens = 0

                for para in paragraphs:
                    p_tokens = count_tokens(para)

                    # Handle single paragraph exceeding chunk size
                    if p_tokens > self.chunk_size:
                        if current_chunk_paras:
                            chunk_str = "\n\n".join(current_chunk_paras)
                            chunks.append(
                                TextChunk(
                                    content=chunk_str,
                                    index=chunk_idx,
                                    section_type=sec_name,
                                    token_count=current_tokens,
                                    parent_metadata={"section": sec_name},
                                )
                            )
                            chunk_idx += 1
                            current_chunk_paras = []
                            current_tokens = 0

                        sub_pieces = self._split_large_text(para, self.chunk_size, self.chunk_overlap)
                        for sp in sub_pieces[:-1]:
                            chunks.append(
                                TextChunk(
                                    content=sp,
                                    index=chunk_idx,
                                    section_type=sec_name,
                                    token_count=count_tokens(sp),
                                    parent_metadata={"section": sec_name},
                                )
                            )
                            chunk_idx += 1

                        if sub_pieces:
                            current_chunk_paras = [sub_pieces[-1]]
                            current_tokens = count_tokens(sub_pieces[-1])
                        continue

                    if current_tokens + p_tokens > self.chunk_size and current_chunk_paras:
                        chunk_str = "\n\n".join(current_chunk_paras)
                        chunks.append(
                            TextChunk(
                                content=chunk_str,
                                index=chunk_idx,
                                section_type=sec_name,
                                token_count=current_tokens,
                                parent_metadata={"section": sec_name},
                            )
                        )
                        chunk_idx += 1
                        # Maintain capped overlap (<= chunk_overlap tokens) without exceeding chunk_size
                        overlap_str = self._tail_overlap_text(current_chunk_paras[-1], self.chunk_overlap)
                        if overlap_str and count_tokens(f"{overlap_str}\n\n{para}") <= self.chunk_size:
                            current_chunk_paras = [overlap_str, para]
                        else:
                            current_chunk_paras = [para]
                        current_tokens = count_tokens("\n\n".join(current_chunk_paras))
                    else:
                        current_chunk_paras.append(para)
                        current_tokens += p_tokens

                if current_chunk_paras:
                    chunk_str = "\n\n".join(current_chunk_paras)
                    chunks.append(
                        TextChunk(
                            content=chunk_str,
                            index=chunk_idx,
                            section_type=sec_name,
                            token_count=current_tokens,
                            parent_metadata={"section": sec_name},
                        )
                    )
                    chunk_idx += 1

        return chunks
