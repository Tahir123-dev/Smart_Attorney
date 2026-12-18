from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any

import numpy as np
import structlog

from app.config import settings
from app.services.nlp_pipeline import NLPPipeline
from app.services.rag_pipeline import RAGPipeline

logger = structlog.get_logger(__name__)

try:
    import shap
    import xgboost as xgb
    _SHAP_XGB_AVAILABLE = True
except ImportError:
    _SHAP_XGB_AVAILABLE = False

try:
    from sklearn.linear_model import LogisticRegression
    _SKLEARN_AVAILABLE = True
except ImportError:
    _SKLEARN_AVAILABLE = False

try:
    from langchain_core.messages import HumanMessage, SystemMessage
    from langchain_openai import ChatOpenAI
    _LANGCHAIN_AVAILABLE = True
except ImportError:
    _LANGCHAIN_AVAILABLE = False


EXPLAINABILITY_DISCLAIMER = (
    "DISCLAIMER: This demonstration model uses synthetic examples. Its score measures document signals only. "
    "It cannot estimate the chance of winning or assess the merits of your case. This is not legal advice."
)

FEATURE_SPEC: list[tuple[str, str, str]] = [
    (
        "statutory_alignment",
        "Statute mentions",
        "Presence of specific Pakistani statutes and exact statutory sections mentioned in the document.",
    ),
    (
        "precedent_support",
        "Retrieved text overlap",
        "Overlap between words in your submission and the retrieved material. This does not establish legal relevance.",
    ),
    (
        "documentary_evidence",
        "Documentary Completeness",
        "Length, number of chunks and recognized headings. This does not measure evidence quality.",
    ),
    (
        "procedural_compliance",
        "Document structure",
        "Presence of named parties, a heading and a request for relief.",
    ),
    (
        "limitation_timeliness",
        "Date information",
        "Whether dates or time limits are mentioned. No deadlines are calculated.",
    ),
    (
        "jurisdiction_clarity",
        "Jurisdictional Clarity",
        "Whether a court and city were recognized.",
    ),
    (
        "financial_substantiation",
        "Claim & Relief Specificity",
        "Clarity of quantified monetary claims (PKR) or specific equitable/bail relief requested.",
    ),
    (
        "interim_urgency",
        "Urgency terms",
        "Indicators of prima facie urgency, irreparable harm, or grounds for further inquiry.",
    ),
]


@dataclass
class ExplainabilityOutput:
    predicted_probability: float
    risk_band: str
    base_value: float
    feature_values: dict[str, float]
    top_contributions: list[dict[str, Any]]
    all_contributions: list[dict[str, Any]]
    plain_english_explanation: str
    disclaimer: str = EXPLAINABILITY_DISCLAIMER


class ExplainabilityService:
    """Demonstrate contributions to a synthetic model of document features."""

    _cached_model: Any = None
    _cached_explainer: Any = None

    def __init__(
        self,
        nlp_pipeline: NLPPipeline | None = None,
        rag_pipeline: RAGPipeline | None = None,
    ) -> None:
        self.nlp = nlp_pipeline or NLPPipeline()
        self.rag = rag_pipeline or RAGPipeline()
        self.llm = None
        if _LANGCHAIN_AVAILABLE and settings.OPENAI_API_KEY:
            llm_kwargs: dict[str, Any] = {
                "model": settings.AI_CHAT_MODEL,
                "temperature": 0.2,
                "api_key": settings.OPENAI_API_KEY,
            }
            if settings.effective_api_base:
                llm_kwargs["base_url"] = settings.effective_api_base
            self.llm = ChatOpenAI(**llm_kwargs)

    @classmethod
    def _ensure_model(cls) -> tuple[Any, Any]:
        """Lazily train a deterministic XGBoost classifier and build its SHAP TreeExplainer."""
        if not _SHAP_XGB_AVAILABLE and not _SKLEARN_AVAILABLE:
            raise RuntimeError("xgboost/shap or scikit-learn is required for Module 4.6 Explainability.")

        if cls._cached_model is not None and cls._cached_explainer is not None:
            return cls._cached_model, cls._cached_explainer

        rng = np.random.default_rng(42)
        n_samples = 600
        X = rng.uniform(0.05, 0.98, size=(n_samples, len(FEATURE_SPEC)))

        # Domain-informed log-odds weights for Pakistani civil/criminal preliminary merits
        weights = np.array([1.85, 2.05, 1.45, 1.30, 1.15, 0.95, 0.85, 1.10])
        logits = (X - 0.5) @ weights + rng.normal(0.0, 0.35, size=n_samples)
        y = (logits > 0.0).astype(int)

        if _SHAP_XGB_AVAILABLE:
            model = xgb.XGBClassifier(
                n_estimators=45,
                max_depth=3,
                learning_rate=0.12,
                subsample=0.9,
                random_state=42,
                eval_metric="logloss",
            )
            model.fit(X, y)
            explainer = shap.TreeExplainer(model)
        else:
            model = LogisticRegression(random_state=42)
            model.fit(X, y)
            explainer = ("linear_exact", X.mean(axis=0))

        cls._cached_model = model
        cls._cached_explainer = explainer
        return model, explainer

    async def derive_features_from_text(
        self,
        text: str,
        chunk_count: int = 0,
        overrides: dict[str, float | None] | None = None,
    ) -> dict[str, float]:
        """Compute normalized [0..1] case features from legal text, NER entities, and RAG hits."""
        entities = await self.nlp.extract_entities(text)
        sections = await self.nlp.classify_sections(text)
        rag_hits = await self.rag.search(query=text[:400] or "Pakistani legal relief", top_k=5)

        # Normalized ranking scores always give the first hit 1.0, even if
        # unrelated. Use observable word overlap, never a merits estimate.
        terms = set(re.findall(r"[a-z]{4,}", text.lower())) - RAGPipeline._SPARSE_STOPWORDS
        overlap = max((len(terms.intersection(re.findall(r"[a-z]{4,}", hit.get("content", "").lower())))
                       for hit in rag_hits), default=0) / max(1, len(terms))

        statute_count = len(entities.invoked_statutes) + len(entities.statutory_provisions)
        section_types = {s.section_type for s in sections}
        lower = text.lower()

        computed = {
            "statutory_alignment": min(0.95, 0.25 + 0.16 * statute_count),
            "precedent_support": min(0.95, overlap),
            "documentary_evidence": min(
                0.95, 0.22 + 0.08 * min(chunk_count, 5) + 0.08 * len(section_types) + min(0.2, len(text) / 6000)
            ),
            "procedural_compliance": min(
                0.95,
                0.30
                + (0.20 if entities.petitioners and entities.respondents else 0.0)
                + (0.20 if "CAUSE_TITLE" in section_types else 0.0)
                + (0.20 if "PRAYER_RELIEF" in section_types else 0.0),
            ),
            "limitation_timeliness": 0.78
            if entities.disputed_dates
            else (0.62 if "within" in lower or "limitation" in lower else 0.48),
            "jurisdiction_clarity": min(
                0.95,
                0.22
                + (0.42 if entities.court_name else 0.0)
                + (0.25 if entities.jurisdiction_city else 0.0),
            ),
            "financial_substantiation": 0.82
            if entities.claim_amount_pkr
            else (0.68 if any(k in lower for k in ("bail", "surety", "injunction", "declaration")) else 0.42),
            "interim_urgency": 0.80
            if any(
                k in lower
                for k in ("irreparable", "prima facie", "balance of convenience", "further inquiry", "status quo", "stay")
            )
            else 0.46,
        }

        if overrides:
            for key, val in overrides.items():
                if key in computed and val is not None:
                    computed[key] = float(max(0.0, min(1.0, val)))

        return {k: round(float(v), 4) for k, v in computed.items()}

    async def explain_case(
        self,
        *,
        text: str = "",
        chunk_count: int = 0,
        overrides: dict[str, float | None] | None = None,
    ) -> ExplainabilityOutput:
        """Run XGBoost inference and exact SHAP TreeExplainer attribution."""
        feature_values = await self.derive_features_from_text(
            text=text or "General Pakistani legal matter",
            chunk_count=chunk_count,
            overrides=overrides,
        )

        model, explainer = self._ensure_model()
        ordered_keys = [key for key, _, _ in FEATURE_SPEC]
        row = np.array([[feature_values[k] for k in ordered_keys]], dtype=float)

        prob = float(model.predict_proba(row)[0][1])

        if isinstance(explainer, tuple) and explainer[0] == "linear_exact":
            mean_vec = explainer[1]
            coef = model.coef_[0]
            intercept = float(model.intercept_[0])
            shap_vec = coef * (row[0] - mean_vec)
            base_val = float(intercept + np.dot(coef, mean_vec))
        else:
            shap_raw = explainer.shap_values(row)

            # Handle shap >=0.45 array shapes cleanly across versions
            if isinstance(shap_raw, list):
                shap_vec = np.asarray(shap_raw[1][0], dtype=float)
                ev = explainer.expected_value
                base_val = float(ev[1] if isinstance(ev, (list, np.ndarray)) and len(np.atleast_1d(ev)) > 1 else np.atleast_1d(ev)[0])
            else:
                arr = np.asarray(shap_raw, dtype=float)
                shap_vec = arr[0, :, 1] if arr.ndim == 3 else arr[0]
                ev = np.atleast_1d(explainer.expected_value)
                base_val = float(ev[1] if len(ev) > 1 else ev[0])

        total_abs = float(np.sum(np.abs(shap_vec))) or 1.0
        contributions: list[dict[str, Any]] = []
        for idx, (key, label, desc) in enumerate(FEATURE_SPEC):
            sv = float(shap_vec[idx])
            contributions.append(
                {
                    "feature": key,
                    "label": label,
                    "feature_value": round(feature_values[key], 3),
                    "shap_value": round(sv, 4),
                    "direction": "positive" if sv >= 0 else "negative",
                    "impact_percent": round(abs(sv) / total_abs * 100.0, 1),
                    "description": desc,
                }
            )

        sorted_contribs = sorted(contributions, key=lambda c: abs(c["shap_value"]), reverse=True)
        top_5 = sorted_contribs[:5]

        prob_pct = round(prob * 100.0, 1)
        if prob >= 0.68:
            risk_band = "High signal count"
        elif prob >= 0.45:
            risk_band = "Moderate"
        else:
            risk_band = "Low signal count"

        explanation = await self._build_plain_english_explanation(
            prob_pct=prob_pct,
            risk_band=risk_band,
            top_5=top_5,
        )

        return ExplainabilityOutput(
            predicted_probability=prob_pct,
            risk_band=risk_band,
            base_value=round(base_val, 4),
            feature_values=feature_values,
            top_contributions=top_5,
            all_contributions=sorted_contribs,
            plain_english_explanation=explanation,
            disclaimer=EXPLAINABILITY_DISCLAIMER,
        )

    async def _build_plain_english_explanation(
        self,
        *,
        prob_pct: float,
        risk_band: str,
        top_5: list[dict[str, Any]],
    ) -> str:
        factors_text = "\n".join(
            f"- {c['label']}: score {c['feature_value']:.2f}, SHAP impact {c['shap_value']:+.3f} ({c['direction']}, {c['impact_percent']}% share)"
            for c in top_5
        )
        if self.llm is not None:
            try:
                resp = await self.llm.ainvoke(
                    [
                        SystemMessage(
                            content=(
                                "Explain these document features from a synthetic demonstration model in clear, plain English "
                                "for a Pakistani citizen without legal jargon. Keep it concise (2 short paragraphs) "
                                "Never infer merits, legal compliance, timeliness or the likelihood of winning."
                            )
                        ),
                        HumanMessage(
                            content=(
                                f"Demo score: {prob_pct}/100 ({risk_band})\n"
                                f"Top 5 SHAP Feature Contributions:\n{factors_text}"
                            )
                        ),
                    ]
                )
                txt = str(resp.content).strip()
                if txt:
                    return txt
            except Exception as exc:
                logger.warning("explainability_llm_failed_using_template", error=str(exc))

        positives = [c["label"] for c in top_5 if c["direction"] == "positive"]
        negatives = [c["label"] for c in top_5 if c["direction"] == "negative"]

        pos_phrase = (
            f"The strongest supporting drivers are {', '.join(positives[:3])}."
            if positives
            else "No single feature currently provides a strong upward push."
        )
        neg_phrase = (
            f" Features lowering the demonstration score include {', '.join(negatives[:3])}."
            if negatives
            else " None of the top factors are exerting a negative drag."
        )
        top_driver = top_5[0]
        return (
            f"The demonstration model gives the document "
            f"{prob_pct}/100 for its recorded features. {pos_phrase}{neg_phrase} "
            f"The single largest contributor is {top_driver['label']} ({top_driver['impact_percent']}% of total "
            f"attribution, SHAP {top_driver['shap_value']:+.3f})."
        )
