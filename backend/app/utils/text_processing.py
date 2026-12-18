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


# These patterns identify references, not the legal soundness of a claim.
# Preserve the exact span for removal even when spacing or case varies.
_STATUTES = {
    "PPC": r"P\.?P\.?C\.?|Pakistan Penal Code",
    "CPC": r"C\.?P\.?C\.?|Code of Civil Procedure",
    "CRPC": r"Cr\.?P\.?C\.?|Code of Criminal Procedure",
    "CONTRACT": r"Contract Act",
    "CONSTITUTION": r"Constitution(?: of Pakistan)?",
    "RELIEF": r"Specific Relief Act",
    "LIMITATION": r"Limitation Act",
}
_STATUTE = "(?:" + "|".join(_STATUTES.values()) + r")(?!\w)(?:,? +\d{4})?"
_NUMBER = r"\d+(?:[-\u2013]?[A-Z])?(?:\(\w+\))*"
_LIST = _NUMBER + rf"(?:(?: *, *| +and +| *[&/] *){_NUMBER})*"
_REFERENCE = re.compile(
    r"(?<!\w)(?:"
    r"\d{4}\s+(?:SCMR|PLD|CLC|MLD|YLR|PCrLJ|AIR|SCC|PLJ|PLR)\s+\d+"
    r"|(?:PLD|AIR)\s+\d{4}\s+[A-Za-z.]+\s+\d+"
    r"|\(\d{4}\)\s*\d+\s+SCC\s+\d+"
    r"|\[\d{4}\]\s*(?:\d+\s+)?[A-Z]{2,8}(?:\s+(?:Civ|Crim|Admin|Comm|Ch|QB|KB))?\s+\d+"
    r"|(?:W\.P\.|C\.P\.|Crl\.A\.|Civil Appeal|Suit|FIR)\s*(?:No\.?\s*)?\d+\s*(?:of|[-/])\s*\d{2,4}"
    rf"|(?:(?P<prefix>{_STATUTE}) *,? +)?"
    rf"(?P<provision>(?:Sections?|Sec\.?|u/s|Articles?|Art\.?) +{_LIST}"
    rf"|Order +(?:[IVXLCDM]+|\d+) +Rules? +{_LIST})"
    rf"(?: +(?:of +)?(?:the +)?(?P<suffix>{_STATUTE}))?"
    r")(?!\w)", re.IGNORECASE
)


def extract_citation_patterns(text: str) -> list[str]:
    return sorted({m.group() for m in _REFERENCE.finditer(text)})


def _normalized(ref: str) -> str:
    value = " ".join(ref.upper().split()).replace("–", "-")
    value = re.sub(r"^(SEC\.?|U/S) ", "SECTION ", value)
    return re.sub(r"^ART\.? ", "ARTICLE ", value)


def _reference_key(match: re.Match) -> tuple[str, str | None]:
    provision = match.group("provision")
    if not provision:
        return _normalized(match.group()), None
    name = match.group("prefix") or match.group("suffix") or ""
    statute = next((key for key, pattern in _STATUTES.items() if re.match(pattern, name, re.I)), None)
    return _normalized(provision), statute


def audit_citations(draft: str, sources: list[dict[str, Any]], case_number: str | None = None) -> tuple[bool, list[str]]:
    """Match case labels exactly and respect named statutes when checking provisions."""
    allowed: set[tuple[str, str | None]] = set()
    for source in sources:
        label = source.get("citation") or ""
        if not label:
            continue
        for match in _REFERENCE.finditer(label):
            allowed.add(_reference_key(match))
        for match in _REFERENCE.finditer(source.get("content") or ""):
            if match.group("provision"):
                allowed.add(_reference_key(match))
    identifiers = {identifier for identifier, _ in allowed}
    own = _normalized(case_number or "")
    matched = False
    invalid = set()
    for match in _REFERENCE.finditer(draft):
        identifier, statute = _reference_key(match)
        if identifier == own and not match.group("provision"):
            continue
        if (identifier, statute) in allowed or (not statute and identifier in identifiers):
            matched = True
        else:
            invalid.add(match.group())
    return matched and not invalid, sorted(invalid)


def redact_citations(draft: str, invalid: list[str]) -> str:
    bad = set(invalid)
    return _REFERENCE.sub(lambda m: "[Citation Removed - Unverified]" if m.group() in bad else m.group(), draft)


def wrap_user_content(text: str, tag: str = "user_submitted_brief") -> str:
    """Encase user-supplied text inside XML boundaries for prompt-injection defense."""
    sanitized = text.replace(f"<{tag}>", "").replace(f"</{tag}>", "")
    return f"<{tag}>\n{sanitized}\n</{tag}>"
