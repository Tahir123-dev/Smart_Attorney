from __future__ import annotations

import re
import unicodedata
from typing import Any

try:
    import tiktoken
    _TIKTOKEN_AVAILABLE = True
except ImportError:
    _TIKTOKEN_AVAILABLE = False


def count_tokens(text: str, model: str = "cl100k_base") -> int:
    """Estimate token count for a text using tiktoken or whitespace fallback."""
    if not text:
        return 0
    if _TIKTOKEN_AVAILABLE:
        try:
            encoding = tiktoken.get_encoding(model)
            return len(encoding.encode(text))
        except Exception:
            pass
    # Rough estimation fallback: ~4 chars per token in English
    return max(1, len(text.split()))


def sanitize_text(text: str, max_chars: int = 500_000) -> str:
    """Strip null bytes, normalize unicode, and enforce maximum length."""
    if not text:
        return ""
    # Strip null bytes and non-printable control characters (except newline, tab, cr)
    cleaned = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", text)
    # Unicode NFKC normalization
    cleaned = unicodedata.normalize("NFKC", cleaned)
    # Truncate if exceeds safety limit
    return cleaned[:max_chars].strip()


def extract_citation_patterns(text: str) -> list[str]:
    """Find Pakistani and South Asian case law citations using regex patterns.
    Examples:
        - 2023 SCMR 1234
        - PLD 2021 SC 456
        - 2022 CLC 789
        - 2020 MLD 1011
        - 2019 YLR 55
        - 2024 PCrLJ 12
    """
    patterns = [
        r"\b\d{4}\s+(?:SCMR|PLD|CLC|MLD|YLR|PCrLJ|AIR|SCC)\s+\d+\b",
        r"\b(?:PLD|AIR)\s+\d{4}\s+[A-Za-z]+\s+\d+\b",
        r"\b(?:W\.P\.|C\.P\.|Crl\.A\.|Civil Appeal)\s+(?:No\.\s*)?\d+(?:\s*(?:of|-)\s*\d{4})\b",
    ]
    citations: set[str] = set()
    for pat in patterns:
        matches = re.findall(pat, text, flags=re.IGNORECASE)
        for m in matches:
            citations.add(re.sub(r"\s+", " ", m).strip())
    return sorted(list(citations))


def wrap_user_content(text: str, tag: str = "user_submitted_brief") -> str:
    """Encase user-supplied text inside XML boundaries for prompt-injection defense."""
    sanitized = text.replace(f"<{tag}>", "").replace(f"</{tag}>", "")
    return f"<{tag}>\n{sanitized}\n</{tag}>"
