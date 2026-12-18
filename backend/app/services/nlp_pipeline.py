from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any

import structlog

logger = structlog.get_logger(__name__)


@dataclass
class ExtractedEntity:
    entity_type: str
    value: str
    confidence: float
    span_start: int | None = None
    span_end: int | None = None


@dataclass
class SectionClassification:
    section_type: str
    start: int
    end: int
    text: str


@dataclass
class StatuteReference:
    raw_text: str
    normalized_name: str
    provisions: list[str] = field(default_factory=list)


@dataclass
class LegalEntityExtraction:
    court_name: str | None = None
    jurisdiction_city: str | None = None
    case_number: str | None = None
    petitioners: list[str] = field(default_factory=list)
    respondents: list[str] = field(default_factory=list)
    invoked_statutes: list[str] = field(default_factory=list)
    statutory_provisions: list[str] = field(default_factory=list)
    disputed_dates: list[str] = field(default_factory=list)
    claim_amount_pkr: float | None = None
    all_entities: list[ExtractedEntity] = field(default_factory=list)


class NLPPipeline:
    """Module 4.2: Legal NLP Information Extraction & Section Segmentation."""

    # Canonical statute mapping for Pakistani Law
    STATUTE_CANONICAL_MAP = {
        "p.p.c": "Pakistan Penal Code 1860",
        "ppc": "Pakistan Penal Code 1860",
        "pakistan penal code": "Pakistan Penal Code 1860",
        "c.p.c": "Code of Civil Procedure 1908",
        "cpc": "Code of Civil Procedure 1908",
        "code of civil procedure": "Code of Civil Procedure 1908",
        "cr.p.c": "Code of Criminal Procedure 1898",
        "crpc": "Code of Criminal Procedure 1898",
        "code of criminal procedure": "Code of Criminal Procedure 1898",
        "specific relief act": "Specific Relief Act 1877",
        "contract act": "Contract Act 1872",
        "constitution": "Constitution of the Islamic Republic of Pakistan 1973",
        "constitution of pakistan": "Constitution of the Islamic Republic of Pakistan 1973",
        "qanun-e-shahadat": "Qanun-e-Shahadat Order 1984",
        "qso": "Qanun-e-Shahadat Order 1984",
        "family courts act": "Family Courts Act 1964",
        "anti-terrorism act": "Anti-Terrorism Act 1997",
        "ata": "Anti-Terrorism Act 1997",
    }

    PAKISTANI_CITIES = [
        "Islamabad", "Lahore", "Karachi", "Peshawar", "Quetta", "Rawalpindi",
        "Faisalabad", "Multan", "Gujranwala", "Sialkot", "Bahawalpur", "Abbottabad", "Hyderabad", "Sukkur", "Gujrat", "Sargodha"
    ]

    async def extract_entities(self, text: str) -> LegalEntityExtraction:
        """Extract all legal entities from input document text."""
        result = LegalEntityExtraction()
        entities: list[ExtractedEntity] = []

        # 1. Court Name
        court_match = re.search(
            r"\b(?:IN\s+THE\s+)?((?:SUPREME\s+COURT\s+OF\s+PAKISTAN|HIGH\s+COURT\s+OF\s+[A-Za-z]+|"
            r"LAHORE\s+HIGH\s+COURT|SINDH\s+HIGH\s+COURT|PESHAWAR\s+HIGH\s+COURT|"
            r"ISLAMABAD\s+HIGH\s+COURT|BALOCHISTAN\s+HIGH\s+COURT|"
            r"(?:COURT\s+OF\s+)?(?:SENIOR\s+)?CIVIL\s+JUDGE|"
            r"(?:COURT\s+OF\s+)?(?:ADDITIONAL\s+)?SESSIONS\s+JUDGE|"
            r"DISTRICT\s+COURT|FAMILY\s+COURT|BANKING\s+COURT|LABOUR\s+COURT))\b",
            text,
            flags=re.IGNORECASE,
        )
        if court_match:
            c_name = re.sub(r"\s+", " ", court_match.group(1)).title()
            result.court_name = c_name
            entities.append(ExtractedEntity("COURT", c_name, 0.95, court_match.start(), court_match.end()))

        # 2. Jurisdiction City
        cities = list(re.finditer(r"\b(?:" + "|".join(self.PAKISTANI_CITIES) + r")\b", text, re.I))
        if cities:
            # Prefer the court heading to city mentions further down the filing.
            match_city = min(cities, key=lambda m: abs(m.start() - court_match.start())) if court_match else cities[0]
            city = match_city.group().title()
            result.jurisdiction_city = city
            entities.append(ExtractedEntity("JURISDICTION", city, 0.90, match_city.start(), match_city.end()))

        # 3. Case Number
        case_no_match = re.search(
            r"\b((?:W\.?P\.?|C\.?P\.?|Crl\.?\s*A\.?|Civil\s+Revision|Suit|FIR)\s*(?:No\.?)?\s*\d+\s*(?:of|-|/)\s*\d{2,4})\b",
            text,
            flags=re.IGNORECASE,
        )
        if case_no_match:
            c_num = case_no_match.group(1).strip()
            result.case_number = c_num
            entities.append(ExtractedEntity("CASE_NUMBER", c_num, 0.90, case_no_match.start(), case_no_match.end()))

        # 4. Parties (Petitioner / Appellant vs Respondent / Defendant)
        vs_match = re.search(
            r"([A-Za-z0-9 &,\.\-]{3,80}?)\s*(?:\.\.\.|\s+)?(?:\(?(?:Petitioner|Appellant|Plaintiff)\)?)?\s*(?:\r?\n|\s)+\s*(?:VERSUS|VS\.?|V/S|V\.)\s*(?:\r?\n|\s)+\s*([A-Za-z0-9 &,\.\-]+?)(?:\s*\(?(?:Respondent|Defendant)\)?)?(?=\r?\n|$)",
            text,
            flags=re.IGNORECASE,
        )
        if vs_match:
            pet = re.sub(r"\s+", " ", vs_match.group(1)).strip(" .,\n")
            resp = re.sub(r"\s+", " ", vs_match.group(2)).strip(" .,\n")
            if len(pet) > 2 and "COURT" not in pet.upper():
                result.petitioners.append(pet)
                entities.append(ExtractedEntity("PETITIONER", pet, 0.88))
            if len(resp) > 2:
                result.respondents.append(resp)
                entities.append(ExtractedEntity("RESPONDENT", resp, 0.88))

        for label, kind, names in (
            ("Plaintiff|Petitioner|Appellant", "PETITIONER", result.petitioners),
            ("Defendant|Respondent", "RESPONDENT", result.respondents),
        ):
            for match in re.finditer(rf"^[ \t]*(?:{label})[ \t]*:[ \t]*([^\r\n]{{2,150}})", text, re.I | re.M):
                name = match.group(1).strip()
                if name and name not in names:
                    names.append(name)
                    entities.append(ExtractedEntity(kind, name, 0.88, match.start(1), match.end(1)))

        # 5. Statutes
        statute_patterns = [
            r"\b(Pakistan\s+Penal\s+Code(?:\s*,?\s*1860)?|P\.?P\.?C\.?)\b",
            r"\b(Code\s+of\s+Civil\s+Procedure(?:\s*,?\s*1908)?|C\.?P\.?C\.?)\b",
            r"\b(Code\s+of\s+Criminal\s+Procedure(?:\s*,?\s*1898)?|Cr\.?P\.?C\.?)\b",
            r"\b(Specific\s+Relief\s+Act(?:\s*,?\s*1877)?)\b",
            r"\b(Contract\s+Act(?:\s*,?\s*1872)?)\b",
            r"\b(Constitution\s+of\s+(?:the\s+Islamic\s+Republic\s+of\s+)?Pakistan(?:\s*,?\s*1973)?)\b",
            r"\b(Qanun-e-Shahadat\s+Order(?:\s*,?\s*1984)?|Q\.?S\.?O\.?)\b",
            r"\b(Family\s+Courts\s+Act(?:\s*,?\s*1964)?)\b",
            r"\b([A-Z][a-zA-Z\s]+(?:Act|Ordinance|Order)\s*,\s*\d{4})\b",
        ]
        found_statutes: set[str] = set()
        for pat in statute_patterns:
            for match in re.finditer(pat, text, flags=re.IGNORECASE):
                raw_stat = match.group(1).strip()
                normalized = self._normalize_statute(raw_stat)
                found_statutes.add(normalized)
                entities.append(ExtractedEntity("STATUTE", normalized, 0.92, match.start(), match.end()))
        result.invoked_statutes = sorted(list(found_statutes))

        # 6. Statutory Provisions (Sections, Orders, Rules, Articles)
        provision_patterns = [
            r"\b(?:Section|Sec\.?|u/s)\s+(\d+(?:-?[A-Za-z])?(?:\s*-\s*\d+[A-Za-z]?)?)\b",
            r"\b(Order\s+[IVXLCDM]+\s+(?:Rule|R\.)\s+\d+)\b",
            r"\b(Article\s+\d+(?:-?[A-Za-z])?)\b",
        ]
        found_provisions: set[str] = set()
        for pat in provision_patterns:
            for m in re.finditer(pat, text, flags=re.IGNORECASE):
                prov = re.sub(r"\s+", " ", m.group(0)).strip()
                found_provisions.add(prov)
                entities.append(ExtractedEntity("PROVISION", prov, 0.85, m.start(), m.end()))
        result.statutory_provisions = sorted(list(found_provisions))

        # 7. Disputed Dates
        date_patterns = [
            r"\b(\d{1,2}[-/\.]\d{1,2}[-/\.]\d{2,4})\b",
            r"\b((?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2}(?:st|nd|rd|th)?,?\s+\d{4})\b",
            r"\b(\d{1,2}(?:st|nd|rd|th)?\s+(?:January|February|March|April|May|June|July|August|September|October|November|December),?\s+\d{4})\b",
        ]
        found_dates: set[str] = set()
        for pat in date_patterns:
            for m in re.finditer(pat, text, flags=re.IGNORECASE):
                d_str = m.group(1).strip()
                found_dates.add(d_str)
                entities.append(ExtractedEntity("DATE", d_str, 0.80, m.start(), m.end()))
        result.disputed_dates = sorted(list(found_dates))[:10]  # top 10 dates

        # 8. Claim Amount
        amount_match = re.search(
            r"\b(?:Rs\.?|PKR)\s*([\d,]+(?:\.\d+)?)\s*(?:/-\s*)?(?:(Lac|Lakh|Crore|Million|Billion)\b)?",
            text,
            flags=re.IGNORECASE,
        )
        if amount_match:
            try:
                num_part = amount_match.group(1).replace(",", "")
                val = float(num_part)
                units = {"lac": 100_000, "lakh": 100_000, "crore": 10_000_000,
                         "million": 1_000_000, "billion": 1_000_000_000}
                val *= units.get((amount_match.group(2) or "").lower(), 1)
                result.claim_amount_pkr = val
                entities.append(ExtractedEntity("AMOUNT", f"PKR {val:,.2f}", 0.85))
            except Exception:
                pass

        result.all_entities = entities
        return result

    def _normalize_statute(self, raw: str) -> str:
        """Map raw statute mentions to canonical official titles."""
        clean = re.sub(r"[,\.]", "", raw).strip().lower()
        # Exact match first
        if clean in self.STATUTE_CANONICAL_MAP:
            return self.STATUTE_CANONICAL_MAP[clean]
        # Word boundary match to prevent short-abbreviation false positives
        for k, canonical in self.STATUTE_CANONICAL_MAP.items():
            if re.search(r"\b" + re.escape(k) + r"\b", clean):
                return canonical
        return raw.strip().title()

    async def classify_sections(self, text: str) -> list[SectionClassification]:
        """Classify key structural sections of a legal filing."""
        section_markers = [
            ("CAUSE_TITLE", r"^(?:IN\s+THE\s+(?:[A-Z]+\s+)*(?:COURT|HIGH\s+COURT|SUPREME\s+COURT)|BEFORE\s+THE)"),
            ("FACTUAL_BACKGROUND", r"\b(?:BRIEF\s+)?FACTS(?:\s+OF\s+THE\s+CASE)?\b"),
            ("LEGAL_GROUNDS", r"\bGROUNDS(?:\s+OF\s+(?:PETITION|APPEAL))?\b"),
            ("PRAYER_RELIEF", r"\b(?:PRAYER|RELIEF\s+SOUGHT)\b"),
            ("COURT_ORDER", r"\b(?:ORDER\s+SHEET|JUDGMENT|COURT\s+ORDER)\b"),
        ]

        found_markers: list[tuple[str, int]] = []
        for sec_name, pattern in section_markers:
            m = re.search(pattern, text, flags=re.IGNORECASE | re.MULTILINE)
            if m:
                found_markers.append((sec_name, m.start()))

        # Sort by appearance in document
        found_markers.sort(key=lambda x: x[1])

        sections: list[SectionClassification] = []
        if found_markers and found_markers[0][1] > 0:
            preamble = text[:found_markers[0][1]].strip()
            if preamble:
                sections.append(SectionClassification("PREAMBLE", 0, found_markers[0][1], preamble))

        for i, (name, start_idx) in enumerate(found_markers):
            end_idx = found_markers[i + 1][1] if i + 1 < len(found_markers) else len(text)
            sec_text = text[start_idx:end_idx].strip()
            sections.append(SectionClassification(name, start_idx, end_idx, sec_text))

        return sections
