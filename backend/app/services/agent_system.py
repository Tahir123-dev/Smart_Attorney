from __future__ import annotations

import re
from typing import Any, TypedDict

import structlog

from app.config import settings
from app.services.rag_pipeline import RAGPipeline
from app.utils.text_processing import extract_citation_patterns, wrap_user_content

logger = structlog.get_logger(__name__)

# Fallback LangGraph imports
try:
    from langgraph.graph import END, StateGraph
    _LANGGRAPH_AVAILABLE = True
except ImportError:
    _LANGGRAPH_AVAILABLE = False

try:
    from langchain_core.messages import SystemMessage, HumanMessage
    from langchain_openai import ChatOpenAI
    _LANGCHAIN_AVAILABLE = True
except ImportError:
    _LANGCHAIN_AVAILABLE = False


class AgentState(TypedDict):
    raw_text: str
    extracted_entities: dict[str, Any]
    document_sections: list[dict[str, Any]]
    search_queries: list[str]
    retrieved_precedents: list[dict[str, Any]]
    case_analysis: str
    draft_report: str
    citation_errors: list[str]
    retry_count: int
    is_verified: bool
    error: str | None


class LegalAgentSystem:
    """Module 4.4: Stateful Multi-Agent Legal Analysis & Anti-Hallucination Guardrail System."""

    def __init__(self, rag_pipeline: RAGPipeline | None = None) -> None:
        self.rag = rag_pipeline or RAGPipeline()
        self.llm = None
        if _LANGCHAIN_AVAILABLE and settings.OPENAI_API_KEY:
            llm_kwargs: dict[str, Any] = {
                "model": settings.AI_CHAT_MODEL,
                "temperature": 0.1,
                "api_key": settings.OPENAI_API_KEY,
            }
            if settings.effective_api_base:
                llm_kwargs["base_url"] = settings.effective_api_base
            self.llm = ChatOpenAI(**llm_kwargs)
        self._compiled_graph = None
        if _LANGGRAPH_AVAILABLE:
            try:
                self._compiled_graph = self._build_graph().compile()
            except Exception as e:
                logger.warning("langgraph_compilation_failed", error=str(e))
                self._compiled_graph = None

    async def run(self, initial_state: AgentState) -> AgentState:
        """Execute the multi-agent legal reasoning graph."""
        if self._compiled_graph is not None:
            final_state = await self._compiled_graph.ainvoke(initial_state)
            return final_state
        else:
            # Fallback sequential orchestrator if LangGraph is not installed in env
            state = dict(initial_state)
            state = await self._analysis_agent(state)
            state = await self._research_agent(state)
            state = await self._drafting_agent(state)
            state = await self._critic_agent(state)
            while not state.get("is_verified", False) and state.get("retry_count", 0) < 2:
                # Note: _critic_agent already handles incrementing retry_count
                state = await self._drafting_agent(state)
                state = await self._critic_agent(state)
            return state

    def _build_graph(self) -> StateGraph:
        """Construct the LangGraph state machine with validation reflection loop."""
        graph = StateGraph(AgentState)

        graph.add_node("analysis_agent", self._analysis_agent)
        graph.add_node("research_agent", self._research_agent)
        graph.add_node("drafting_agent", self._drafting_agent)
        graph.add_node("critic_agent", self._critic_agent)

        graph.set_entry_point("analysis_agent")
        graph.add_edge("analysis_agent", "research_agent")
        graph.add_edge("research_agent", "drafting_agent")
        graph.add_edge("drafting_agent", "critic_agent")

        def should_retry(state: AgentState) -> str:
            if not state.get("is_verified", False) and state.get("retry_count", 0) < 2:
                logger.info("critic_rejected_draft_retrying", retry_count=state.get("retry_count"))
                return "drafting_agent"
            return END

        graph.add_conditional_edges(
            "critic_agent",
            should_retry,
            {"drafting_agent": "drafting_agent", END: END},
        )

        return graph

    # ── Node 1: Analysis Agent ──────────────────────────────────────────
    async def _analysis_agent(self, state: AgentState) -> AgentState:
        """Analyze case entities, identify legal issues, and formulate search queries."""
        logger.info("agent_node_started", agent="AnalysisAgent")
        entities = state.get("extracted_entities", {})
        statutes = entities.get("invoked_statutes", [])
        provisions = entities.get("statutory_provisions", [])

        queries: list[str] = []
        # Construct focused search queries from structured entities
        if statutes:
            for stat in statutes[:3]:
                queries.append(f"{stat} Pakistani case law precedent")
        if provisions:
            for prov in provisions[:3]:
                queries.append(f"{prov} interpretation Supreme Court of Pakistan")

        if not queries:
            queries = [
                "civil suit injunction stay order Code of Civil Procedure 1908",
                "criminal bail procedure Code of Criminal Procedure 1898",
                "Specific Relief Act declaration of title",
            ]

        case_summary = (
            f"Case involves {entities.get('court_name') or 'Court of Competent Jurisdiction'} in "
            f"{entities.get('jurisdiction_city') or 'Pakistan'}. "
            f"Petitioners: {', '.join(entities.get('petitioners', []) or ['Not Specified'])}. "
            f"Respondents: {', '.join(entities.get('respondents', []) or ['Not Specified'])}. "
            f"Primary statutes identified: {', '.join(statutes or ['General Law'])}."
        )

        state["search_queries"] = queries
        state["case_analysis"] = case_summary
        return state

    # ── Node 2: Research Agent ───────────────────────────────────────────
    async def _research_agent(self, state: AgentState) -> AgentState:
        """Execute hybrid search for each query and aggregate verified legal sources."""
        logger.info("agent_node_started", agent="ResearchAgent")
        queries = state.get("search_queries", [])
        collected_precedents: dict[str, dict[str, Any]] = {}

        for q in queries:
            try:
                results = await self.rag.search(q, top_k=4)
                for item in results:
                    cid = item.get("citation") or item.get("id")
                    if cid and cid not in collected_precedents:
                        collected_precedents[cid] = item
            except Exception as e:
                logger.warning("rag_search_error", query=q, error=str(e))

        state["retrieved_precedents"] = list(collected_precedents.values())
        return state

    # ── Node 3: Drafting Agent ───────────────────────────────────────────
    async def _drafting_agent(self, state: AgentState) -> AgentState:
        """Draft a structured plain-English legal report with mandatory citations."""
        logger.info("agent_node_started", agent="DraftingAgent", retry_count=state.get("retry_count", 0))
        entities = state.get("extracted_entities", {})
        precedents = state.get("retrieved_precedents", [])
        analysis = state.get("case_analysis", "")
        citation_errors = state.get("citation_errors", [])

        # Format retrieved citations for context
        precedents_context = "\n".join(
            f"- [{p.get('citation')}] ({p.get('jurisdiction', 'PK')} - {p.get('doc_type', 'LAW')}): {p.get('content', '')[:250]}..."
            for p in precedents
        ) if precedents else "No external precedents retrieved."

        if self.llm:
            sys_prompt = (
                "You are Smart Attorney's Legal Drafting Engine. You produce objective, structured "
                "legal reports for Pakistani citizens in clear, accessible English.\n\n"
                "CRITICAL INSTRUCTIONS:\n"
                "1. Cite ONLY precedents and statutory provisions that exist in the RETRIEVED SOURCES list below.\n"
                "2. DO NOT fabricate case citations, years, or volume numbers under any circumstances.\n"
                "3. Follow this exact markdown structure:\n"
                "   # Legal Analysis Report\n"
                "   ## 1. Executive Summary\n"
                "   ## 2. Identified Facts & Procedural Posture\n"
                "   ## 3. Applicable Laws & Provisions\n"
                "   ## 4. Relevant Precedents & Authorities\n"
                "   ## 5. Potential Rights, Remedies & Next Steps\n"
                "   ## 6. Important Legal Disclaimer\n"
            )
            feedback = ""
            if citation_errors:
                feedback = (
                    f"\nATTENTION: The Critic Agent rejected the previous draft due to invalid citations: "
                    f"{', '.join(citation_errors)}. REMOVE THEM and use ONLY the permitted sources."
                )

            user_msg = (
                f"Case Analysis:\n{wrap_user_content(analysis, 'case_analysis')}\n\n"
                f"Extracted Entities:\n{entities}\n\n"
                f"RETRIEVED SOURCES (You may only cite from these):\n{precedents_context}\n"
                f"{feedback}\n\n"
                f"Generate the comprehensive legal opinion."
            )

            try:
                resp = await self.llm.ainvoke([SystemMessage(content=sys_prompt), HumanMessage(content=user_msg)])
                report = str(resp.content)
            except Exception as e:
                logger.warning("llm_drafting_failed_using_deterministic_template", error=str(e))
                report = self._generate_deterministic_report(analysis, entities, precedents)
        else:
            report = self._generate_deterministic_report(analysis, entities, precedents)

        state["draft_report"] = report
        return state

    # ── Node 4: Critic Agent (Anti-Hallucination Guardrail) ──────────────
    async def _critic_agent(self, state: AgentState) -> AgentState:
        """Two-phase verification: regex citation extraction + corpus ground-truth matching."""
        logger.info("agent_node_started", agent="CriticAgent")
        draft = state.get("draft_report", "")
        precedents = state.get("retrieved_precedents", [])

        # Allowed citations from RAG + the uploaded document's own case reference
        allowed_citations = {
            re.sub(r"\s+", " ", p.get("citation", "")).strip().upper()
            for p in precedents if p.get("citation")
        }
        own_case_no = state.get("extracted_entities", {}).get("case_number")
        if own_case_no:
            allowed_citations.add(re.sub(r"\s+", " ", str(own_case_no)).strip().upper())
        for raw_cite in extract_citation_patterns(state.get("raw_text", "")):
            allowed_citations.add(re.sub(r"\s+", " ", raw_cite).strip().upper())

        # Phase 1: Extract all citations appearing in the generated draft
        draft_citations = extract_citation_patterns(draft)
        invalid_citations: list[str] = []

        for cite in draft_citations:
            norm_cite = re.sub(r"\s+", " ", cite).strip().upper()
            # If citation does not match any retrieved source, flag as hallucination
            if allowed_citations and not any(allowed in norm_cite or norm_cite in allowed for allowed in allowed_citations):
                invalid_citations.append(cite)

        if invalid_citations:
            logger.warning("critic_detected_unverified_citations", invalid=invalid_citations)
            state["citation_errors"] = invalid_citations
            state["is_verified"] = False
            state["retry_count"] = state.get("retry_count", 0) + 1
            # If max retries reached, strip invalid citations from the report
            if state["retry_count"] >= 2:
                for bad in invalid_citations:
                    draft = draft.replace(bad, "[Citation Removed - Unverified]")
                draft += (
                    "\n\n> **Verification Notice**: Certain unverified legal citations were detected "
                    "and removed to prevent hallucination."
                )
                state["draft_report"] = draft
                state["is_verified"] = False
        else:
            state["citation_errors"] = []
            state["is_verified"] = True

        return state

    def _generate_deterministic_report(
        self,
        analysis: str,
        entities: dict[str, Any],
        precedents: list[dict[str, Any]],
    ) -> str:
        """Deterministic report generator when external LLM API is unavailable."""
        statutes_str = ", ".join(entities.get("invoked_statutes", []) or ["General Civil / Criminal Statutes"])
        provisions_str = ", ".join(entities.get("statutory_provisions", []) or ["General Provisions"])

        prec_section = ""
        if precedents:
            for p in precedents:
                prec_section += f"- **{p.get('citation')}** ({p.get('jurisdiction')}): {p.get('title')}\n  _{p.get('content')[:180]}..._\n\n"
        else:
            prec_section = "_No direct precedents indexed for this specific issue._\n"

        return f"""# Legal Analysis Report

## 1. Executive Summary
This automated legal analysis has been generated for review by a qualified advocate. The matter originates from **{entities.get('court_name') or 'Competent Court'}** in **{entities.get('jurisdiction_city') or 'Pakistan'}**.

## 2. Identified Facts & Procedural Posture
- **Case Reference:** {entities.get('case_number') or 'Not Specified'}
- **Petitioners / Appellants:** {', '.join(entities.get('petitioners', []) or ['None listed'])}
- **Respondents / Defendants:** {', '.join(entities.get('respondents', []) or ['None listed'])}
- **Claim Valuation:** {('PKR ' + f"{entities.get('claim_amount_pkr', 0):,.2f}") if entities.get('claim_amount_pkr') else 'Unliquidated / Injunction'}

## 3. Applicable Laws & Provisions
- **Statutes Invoked:** {statutes_str}
- **Specific Provisions:** {provisions_str}

## 4. Relevant Precedents & Authorities
{prec_section}

## 5. Potential Rights, Remedies & Next Steps
1. **Procedural Verification:** Confirm jurisdiction of {entities.get('court_name') or 'the court'} and limitation periods under the Limitation Act 1908.
2. **Interim Relief:** If an immediate stay or injunction is sought, apply under the relevant provisions (e.g., Order XXXIX Rules 1 & 2 CPC).
3. **Counsel Consultation:** Forward this report to a verified advocate via Smart Attorney's Marketplace for drafting and filing.

## 6. Important Legal Disclaimer
> **Disclaimer:** This document is an AI-assisted analysis for informational purposes only and does not constitute formal legal advice. A licensed attorney must review and verify all claims before filing in any court of law.
"""
