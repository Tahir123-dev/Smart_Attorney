"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { fetchJson, postJson } from "./client";
import { Card, EmptyState, Pill, SectionHead } from "./ui";

type WorkspaceTab = "documents" | "search" | "court-order" | "explainability";

type BackendDocument = {
  id: string;
  filename: string;
  original_filename: string;
  file_size_bytes: number;
  mime_type: string;
  status: string;
  page_count?: number | null;
  created_at?: string;
  chunks_count?: number;
  entities_count?: number;
};

type DocumentChunk = {
  id: string;
  chunk_index: number;
  content: string;
  section_type?: string | null;
  token_count: number;
};

type LegalEntity = {
  id: string;
  entity_type: string;
  value: string;
  confidence: number;
};

type CitationItem = {
  citation: string;
  title?: string;
  content: string;
  score: number;
  jurisdiction: string;
  doc_type: string;
};

type AnalysisReport = {
  id: string;
  document_id?: string | null;
  status: string;
  case_summary?: string | null;
  legal_report_md?: string | null;
  citations?: CitationItem[] | null;
  verified: boolean;
  retry_count?: number;
};

type SearchResult = {
  id?: string;
  citation: string;
  title?: string;
  content: string;
  score: number;
  relevance_score?: number;
  jurisdiction: string;
  doc_type: string;
  snippet?: string;
};

type CourtOrderReply = {
  id: string;
  document_id?: string | null;
  order_type: string;
  applicable_procedure: string;
  issuing_court?: string | null;
  case_number?: string | null;
  response_deadline?: string | null;
  citation_warnings?: string[] | null;
  verified: boolean;
  draft_reply_md: string;
  disclaimer: string;
  created_at?: string;
};

type ShapContribution = {
  feature: string;
  label: string;
  feature_value: number;
  shap_value: number;
  direction: "positive" | "negative";
  impact_percent: number;
  description: string;
};

type ExplainabilityReport = {
  id: string;
  document_id?: string | null;
  predicted_probability: number;
  risk_band: string;
  base_value: number;
  feature_values: Record<string, number>;
  top_contributions: ShapContribution[];
  all_contributions: ShapContribution[];
  plain_english_explanation: string;
  disclaimer: string;
  created_at?: string;
};

type AnalyticsSummary = {
  total_documents: number;
  analyzed_documents: number;
  total_corpus_chunks: number;
  total_court_order_replies: number;
  total_explainability_reports: number;
  average_success_probability?: number | null;
  jurisdiction_breakdown?: Record<string, number>;
};

const AI_CSS = `
.lai-wrap { display: grid; gap: 18px; min-width: 0; }
.lai-subnav { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
.lai-split { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.35fr); gap: 16px; align-items: start; }
.lai-stack { display: grid; gap: 14px; min-width: 0; }
.lai-doc-item { width: 100%; text-align: left; background: var(--bg2); border: 1px solid var(--line); border-radius: 14px; padding: 13px 15px; display: flex; justify-content: space-between; align-items: center; gap: 12px; transition: .2s; }
.lai-doc-item:hover { border-color: var(--ac); }
.lai-doc-item.on { border-color: var(--ac); background: #8b8cff18; box-shadow: inset 3px 0 0 var(--ac); }
.lai-pre { white-space: pre-wrap; word-break: break-word; font: 14px/1.65 var(--f1); background: var(--bg2); border: 1px solid var(--line); border-radius: 14px; padding: 16px; max-height: 460px; overflow-y: auto; }
.lai-tags { display: flex; flex-wrap: wrap; gap: 8px; }
.lai-shap-row { display: grid; gap: 6px; padding: 10px 0; border-top: 1px solid var(--line); }
.lai-shap-row:first-child { border-top: 0; }
.lai-shap-head { display: flex; justify-content: space-between; gap: 10px; font-size: 13px; align-items: center; }
.lai-shap-track { height: 8px; border-radius: 999px; background: #1b1f2e; overflow: hidden; }
.lai-shap-fill { height: 100%; border-radius: 999px; }
.lai-shap-fill.pos { background: linear-gradient(90deg, #34d399, #8bf0b4); }
.lai-shap-fill.neg { background: linear-gradient(90deg, #f59e0b, #ffd28b); }
.lai-actions { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
.lai-disclaimer { border: 1px dashed #ffd28b66; background: #ffd28b12; color: var(--warn); border-radius: 12px; padding: 12px 14px; font-size: 13px; line-height: 1.5; }
.lai-prob-box { display: flex; align-items: baseline; gap: 12px; flex-wrap: wrap; margin: 8px 0 12px; }
.lai-prob-box b { font: 36px var(--f2); color: var(--ac2); }
@media (max-width: 980px) { .lai-split { grid-template-columns: 1fr; } }
`;

function statusTone(status?: string): "ok" | "w" | "" {
  const s = String(status || "").toUpperCase();
  if (s === "EXTRACTED" || s === "ANALYZED" || s === "COMPLETED" || s === "STRONG") return "ok";
  if (s === "PENDING" || s === "PROCESSING" || s === "RUNNING" || s === "MODERATE" || s === "CHALLENGING" || s === "FAILED") return "w";
  return "";
}

function formatBytes(size?: number): string {
  if (!size) return "";
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(2)} MB`;
}

export function LegalAiWorkspace({
  role,
  onForwardReport,
}: {
  role: "client" | "lawyer";
  onForwardReport?: (summaryText: string) => void;
}) {
  const [tab, setTab] = useState<WorkspaceTab>("documents");
  const [backendOnline, setBackendOnline] = useState<boolean | null>(null);
  const [statusMsg, setStatusMsg] = useState("");

  // Documents & Analysis state (Modules 4.1, 4.2, 4.4)
  const [documents, setDocuments] = useState<BackendDocument[]>([]);
  const [selectedDocId, setSelectedDocId] = useState<string>("");
  const [selectedDoc, setSelectedDoc] = useState<BackendDocument | null>(null);
  const [chunks, setChunks] = useState<DocumentChunk[]>([]);
  const [entities, setEntities] = useState<LegalEntity[]>([]);
  const [analysis, setAnalysis] = useState<AnalysisReport | null>(null);
  const [uploading, setUploading] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Search state (Module 4.3)
  const [searchQuery, setSearchQuery] = useState("");
  const [searchJurisdiction, setSearchJurisdiction] = useState("");
  const [searchDocType, setSearchDocType] = useState("");
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);

  // Court Order Reply state (Module 4.5)
  const [orderText, setOrderText] = useState("");
  const [orderDocId, setOrderDocId] = useState("");
  const [respondentName, setRespondentName] = useState("");
  const [respondentCnic, setRespondentCnic] = useState("");
  const [counselName, setCounselName] = useState("");
  const [additionalFacts, setAdditionalFacts] = useState("");
  const [generatingReply, setGeneratingReply] = useState(false);
  const [currentReply, setCurrentReply] = useState<CourtOrderReply | null>(null);
  const [recentReplies, setRecentReplies] = useState<CourtOrderReply[]>([]);

  // Explainability state (Module 4.6)
  const [explainDocId, setExplainDocId] = useState("");
  const [explainSummary, setExplainSummary] = useState("");
  const [explaining, setExplaining] = useState(false);
  const [currentExplain, setCurrentExplain] = useState<ExplainabilityReport | null>(null);
  const [analyticsSummary, setAnalyticsSummary] = useState<AnalyticsSummary | null>(null);

  const checkHealth = useCallback(async () => {
    try {
      const res = await fetch("/api/ai-backend/health", { cache: "no-store" });
      setBackendOnline(res.ok);
    } catch {
      setBackendOnline(false);
    }
  }, []);

  const loadDocuments = useCallback(async () => {
    try {
      const list = await fetchJson<BackendDocument[]>("/api/ai-backend/documents?limit=25");
      setDocuments(Array.isArray(list) ? list : []);
      if (Array.isArray(list) && list.length > 0 && !selectedDocId) {
        setSelectedDocId(list[0].id);
      }
    } catch {
      setDocuments([]);
    }
  }, [selectedDocId]);

  const loadDocDetail = useCallback(async (id: string) => {
    if (!id) return;
    try {
      const data = await fetchJson<{
        document: BackendDocument;
        chunks: DocumentChunk[];
        entities: LegalEntity[];
        analysis: AnalysisReport | null;
      }>(`/api/ai-backend/documents/${encodeURIComponent(id)}`);
      setSelectedDoc(data.document || null);
      setChunks(Array.isArray(data.chunks) ? data.chunks : []);
      setEntities(Array.isArray(data.entities) ? data.entities : []);
      setAnalysis(data.analysis || null);
    } catch {
      setSelectedDoc(null);
    }
  }, []);

  const loadReplies = useCallback(async () => {
    try {
      const list = await fetchJson<CourtOrderReply[]>("/api/ai-backend/court-order");
      setRecentReplies(Array.isArray(list) ? list : []);
      if (Array.isArray(list) && list.length > 0 && !currentReply) {
        setCurrentReply(list[0]);
      }
    } catch {
      // ignore if backend offline
    }
  }, [currentReply]);

  const loadAnalytics = useCallback(async () => {
    try {
      const data = await fetchJson<{ summary: AnalyticsSummary; reports: ExplainabilityReport[] }>(
        "/api/ai-backend/analytics"
      );
      setAnalyticsSummary(data.summary || null);
      if (Array.isArray(data.reports) && data.reports.length > 0 && !currentExplain) {
        setCurrentExplain(data.reports[0]);
      }
    } catch {
      // ignore if backend offline
    }
  }, [currentExplain]);

  useEffect(() => {
    let active = true;
    (async () => {
      if (!active) return;
      await Promise.all([checkHealth(), loadDocuments()]);
    })();
    return () => { active = false; };
  }, [checkHealth, loadDocuments]);

  useEffect(() => {
    if (!selectedDocId) return;
    let active = true;
    (async () => {
      if (!active) return;
      await loadDocDetail(selectedDocId);
    })();
    return () => { active = false; };
  }, [selectedDocId, loadDocDetail]);

  useEffect(() => {
    let active = true;
    (async () => {
      if (!active) return;
      if (tab === "court-order") await loadReplies();
      if (tab === "explainability") await loadAnalytics();
    })();
    return () => { active = false; };
  }, [tab, loadReplies, loadAnalytics]);

  // Poll document / analysis while processing in Celery
  useEffect(() => {
    const docPending = selectedDoc && (selectedDoc.status === "PENDING" || selectedDoc.status === "PROCESSING");
    const analysisPending = analysis && (analysis.status === "PENDING" || analysis.status === "RUNNING");
    if (!selectedDocId || (!docPending && !analysisPending)) return;

    const timer = setInterval(() => {
      void loadDocDetail(selectedDocId);
      void loadDocuments();
    }, 3000);
    return () => clearInterval(timer);
  }, [selectedDocId, selectedDoc, analysis, loadDocDetail, loadDocuments]);

  const handleUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setStatusMsg("Uploading document to FastAPI pipeline…");
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/ai-backend/documents", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Upload failed");
      setStatusMsg(`Uploaded ${file.name}. Extracting legal chunks and entities…`);
      await loadDocuments();
      if (data?.id) setSelectedDocId(data.id);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleTriggerAnalysis = async () => {
    if (!selectedDocId) return;
    setAnalyzing(true);
    setStatusMsg("Dispatching LangGraph 6-agent legal analysis…");
    try {
      const res = await postJson<AnalysisReport>("/api/ai-backend/analysis", {
        document_id: selectedDocId,
      });
      setAnalysis(res);
      setStatusMsg("Multi-agent analysis queued. Critic Agent verification will update shortly.");
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Unable to start analysis");
    } finally {
      setAnalyzing(false);
    }
  };

  const handleDeleteDoc = async (id: string) => {
    try {
      const res = await fetch(`/api/ai-backend/documents/${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Delete failed");
      if (selectedDocId === id) {
        setSelectedDocId("");
        setSelectedDoc(null);
      }
      await loadDocuments();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Delete failed");
    }
  };

  const handleSearch = async () => {
    if (!searchQuery.trim()) return;
    setSearching(true);
    setHasSearched(true);
    try {
      const results = await postJson<SearchResult[]>("/api/ai-backend/search", {
        query: searchQuery.trim(),
        jurisdiction: searchJurisdiction || null,
        doc_type: searchDocType || null,
        top_k: 10,
      });
      setSearchResults(Array.isArray(results) ? results : []);
      setStatusMsg("");
    } catch (err) {
      setSearchResults([]);
      setStatusMsg(err instanceof Error ? err.message : "Search failed");
    } finally {
      setSearching(false);
    }
  };

  const handleGenerateCourtReply = async () => {
    setGeneratingReply(true);
    setStatusMsg("Drafting court order reply and verifying citations…");
    try {
      const reply = await postJson<CourtOrderReply>("/api/ai-backend/court-order", {
        document_id: orderDocId || null,
        order_text: orderText.trim() || null,
        respondent_name: respondentName.trim() || null,
        respondent_cnic: respondentCnic.trim() || null,
        counsel_name: counselName.trim() || null,
        additional_facts: additionalFacts.trim() || null,
      });
      setCurrentReply(reply);
      setStatusMsg("Court order draft reply generated.");
      await loadReplies();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Failed to generate reply");
    } finally {
      setGeneratingReply(false);
    }
  };

  const handleExplain = async () => {
    setExplaining(true);
    setStatusMsg("Computing XGBoost prediction and exact SHAP feature attributions…");
    try {
      const report = await postJson<ExplainabilityReport>("/api/ai-backend/analytics", {
        document_id: explainDocId || null,
        case_summary: explainSummary.trim() || null,
      });
      setCurrentExplain(report);
      setStatusMsg("SHAP explainability report ready.");
      await loadAnalytics();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Explainability calculation failed");
    } finally {
      setExplaining(false);
    }
  };

  const readyDocs = useMemo(
    () => documents.filter((d) => d.status === "EXTRACTED" || d.status === "ANALYZED"),
    [documents]
  );

  const forwardCurrentReport = () => {
    if (!analysis?.legal_report_md) return;
    const digest = `${selectedDoc?.original_filename || "Case Brief"}\n\n${analysis.case_summary || ""}\n\n${analysis.legal_report_md.slice(0, 1200)}`;
    if (typeof window !== "undefined") {
      try {
        window.sessionStorage.setItem("smart_attorney_ai_report_draft", digest);
      } catch {
        // ignore storage errors
      }
    }
    if (onForwardReport) {
      onForwardReport(digest);
    } else if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(digest);
      setStatusMsg("AI legal report summary copied to clipboard.");
    }
  };

  return (
    <div className="lai-wrap">
      <style>{AI_CSS}</style>
      <SectionHead
        title="Legal AI Suite"
        sub={
          role === "lawyer"
            ? "Pakistani legal NER, Hybrid RAG corpus search, LangGraph analysis, Court Order drafting & SHAP explainability."
            : "Upload legal briefs for plain-English multi-agent analysis, verified Pakistani case law, court order replies & outcome explainability."
        }
        action={
          <div className="lai-actions">
            <Pill tone={backendOnline === true ? "ok" : backendOnline === false ? "w" : ""}>
              {backendOnline === true
                ? "Python AI Engine Online"
                : backendOnline === false
                  ? "Python AI Engine Offline"
                  : "Checking AI Engine…"}
            </Pill>
            <button className="btn" type="button" onClick={() => { void checkHealth(); void loadDocuments(); }}>
              Refresh
            </button>
          </div>
        }
      />

      <div className="lai-subnav">
        <button className={`chip ${tab === "documents" ? "on" : ""}`} type="button" onClick={() => setTab("documents")}>
          Documents & Multi-Agent Analysis
        </button>
        <button className={`chip ${tab === "search" ? "on" : ""}`} type="button" onClick={() => setTab("search")}>
          Hybrid Legal Search
        </button>
        <button className={`chip ${tab === "court-order" ? "on" : ""}`} type="button" onClick={() => setTab("court-order")}>
          Court Order Reply (DOCX)
        </button>
        <button className={`chip ${tab === "explainability" ? "on" : ""}`} type="button" onClick={() => setTab("explainability")}>
          SHAP Case Explainability
        </button>
      </div>

      {statusMsg ? <p className="notice">{statusMsg}</p> : null}

      {tab === "documents" ? (
        <div className="lai-split">
          <div className="lai-stack">
            <Card>
              <h3>
                <span>Upload Legal Brief</span>
                <Pill>PDF / DOCX · up to 50 MB</Pill>
              </h3>
              <p className="mut" style={{ marginBottom: 12 }}>
                Extracts court jurisdiction, parties, normalized Pakistani statutes, and runs 6-agent LangGraph verification.
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.docx"
                onChange={(e) => void handleUpload(e)}
                disabled={uploading}
              />
            </Card>

            <Card>
              <h3>
                <span>Processed Documents ({documents.length})</span>
              </h3>
              {documents.length === 0 ? (
                <EmptyState title="No AI documents yet" text="Upload a PDF or DOCX petition, FIR, or contract above." />
              ) : (
                <div className="lai-stack">
                  {documents.map((doc) => (
                    <button
                      key={doc.id}
                      type="button"
                      className={`lai-doc-item ${selectedDocId === doc.id ? "on" : ""}`}
                      onClick={() => setSelectedDocId(doc.id)}
                    >
                      <div style={{ minWidth: 0 }}>
                        <p style={{ fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {doc.original_filename}
                        </p>
                        <small className="mut">
                          {formatBytes(doc.file_size_bytes)}
                          {doc.page_count ? ` · ${doc.page_count} pages` : ""}
                        </small>
                      </div>
                      <Pill tone={statusTone(doc.status)}>{doc.status}</Pill>
                    </button>
                  ))}
                </div>
              )}
            </Card>
          </div>

          <div className="lai-stack">
            {!selectedDoc ? (
              <EmptyState title="Select a document" text="Choose a document on the left to inspect extracted legal entities and run multi-agent analysis." />
            ) : (
              <>
                <Card>
                  <h3>
                    <span>{selectedDoc.original_filename}</span>
                    <Pill tone={statusTone(selectedDoc.status)}>{selectedDoc.status}</Pill>
                  </h3>
                  <div className="lai-actions" style={{ marginBottom: 12 }}>
                    <button
                      className="btn p"
                      type="button"
                      disabled={analyzing || (selectedDoc.status !== "EXTRACTED" && selectedDoc.status !== "ANALYZED")}
                      onClick={() => void handleTriggerAnalysis()}
                    >
                      {analyzing ? "Starting…" : analysis ? "Re-run Multi-Agent Analysis" : "Run Multi-Agent Analysis"}
                    </button>
                    <button
                      className="btn"
                      type="button"
                      onClick={() => {
                        setExplainDocId(selectedDoc.id);
                        setTab("explainability");
                      }}
                    >
                      SHAP Explainability
                    </button>
                    <button
                      className="btn"
                      type="button"
                      onClick={() => {
                        setOrderDocId(selectedDoc.id);
                        setTab("court-order");
                      }}
                    >
                      Draft Court Reply
                    </button>
                    <button className="btn" type="button" onClick={() => void handleDeleteDoc(selectedDoc.id)}>
                      Delete
                    </button>
                  </div>
                  <p className="mut">
                    Chunks extracted: <b>{selectedDoc.chunks_count ?? chunks.length}</b> · Legal entities:{" "}
                    <b>{selectedDoc.entities_count ?? entities.length}</b>
                  </p>
                </Card>

                <Card>
                  <h3><span>Extracted Legal Entities (Module 4.2)</span></h3>
                  {entities.length === 0 ? (
                    <p className="mut">No legal entities extracted yet.</p>
                  ) : (
                    <div className="lai-tags">
                      {entities.map((ent) => (
                        <span key={ent.id} className="tag" title={`Confidence: ${Math.round(ent.confidence * 100)}%`}>
                          {ent.entity_type}: {ent.value}
                        </span>
                      ))}
                    </div>
                  )}
                </Card>

                <Card>
                  <h3>
                    <span>Multi-Agent Report & Critic Audit (Module 4.4)</span>
                    {analysis ? (
                      <Pill tone={analysis.verified ? "ok" : "w"}>
                        {analysis.verified ? "Citations Verified" : analysis.status}
                      </Pill>
                    ) : null}
                  </h3>
                  {!analysis ? (
                    <p className="mut">
                      Click <b>Run Multi-Agent Analysis</b> once extraction completes to generate a plain-English report with verified Pakistani precedents.
                    </p>
                  ) : (
                    <div className="lai-stack">
                      {analysis.case_summary ? <p>{analysis.case_summary}</p> : null}
                      {analysis.legal_report_md ? (
                        <div className="lai-pre">{analysis.legal_report_md}</div>
                      ) : (
                        <p className="mut">Analysis status: {analysis.status}…</p>
                      )}
                      {analysis.legal_report_md ? (
                        <div className="lai-actions">
                          <button className="btn p" type="button" onClick={forwardCurrentReport}>
                            {role === "client" ? "Send Report to Lawyer Inquiry" : "Copy Report Summary"}
                          </button>
                        </div>
                      ) : null}
                    </div>
                  )}
                </Card>
              </>
            )}
          </div>
        </div>
      ) : null}

      {tab === "search" ? (
        <div className="lai-stack">
          <Card>
            <h3><span>Hybrid Dense + Sparse Legal Search (Module 4.3)</span></h3>
            <div className="grid g3" style={{ marginBottom: 12 }}>
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") void handleSearch(); }}
                placeholder="Search Pakistani statutes, Order XXXIX, Section 497 bail, Article 199…"
              />
              <select value={searchJurisdiction} onChange={(e) => setSearchJurisdiction(e.target.value)}>
                <option value="">All Jurisdictions (PK prioritized 1.25x)</option>
                <option value="PK">Pakistan (Binding)</option>
                <option value="UK">United Kingdom (Persuasive)</option>
                <option value="IN">India (Persuasive)</option>
              </select>
              <select value={searchDocType} onChange={(e) => setSearchDocType(e.target.value)}>
                <option value="">All Types (Statutes & Judgments)</option>
                <option value="STATUTE">Statutes</option>
                <option value="JUDGMENT">Case Judgments</option>
              </select>
            </div>
            <button className="btn p" type="button" disabled={searching || !searchQuery.trim()} onClick={() => void handleSearch()}>
              {searching ? "Searching…" : "Search Legal Corpus"}
            </button>
          </Card>

          {hasSearched ? (
            searchResults.length === 0 ? (
              <EmptyState title="No matching authorities" text="Try broader statutory terms like 'injunction', 'bail', or 'Section 420'." />
            ) : (
              <div className="lai-stack">
                {searchResults.map((hit, idx) => (
                  <Card key={`${hit.citation}-${idx}`}>
                    <h3>
                      <span>{hit.title || hit.citation}</span>
                      <div className="lai-actions">
                        <Pill tone={hit.jurisdiction === "PK" ? "ok" : "w"}>{hit.jurisdiction}</Pill>
                        <Pill>{hit.doc_type}</Pill>
                        <Pill>RRF {Number(hit.relevance_score ?? hit.score).toFixed(4)}</Pill>
                      </div>
                    </h3>
                    <p style={{ fontWeight: 700, marginBottom: 6 }}>{hit.citation}</p>
                    <p className="mut">{hit.snippet || hit.content}</p>
                  </Card>
                ))}
              </div>
            )
          ) : null}
        </div>
      ) : null}

      {tab === "court-order" ? (
        <div className="lai-split">
          <Card>
            <h3><span>Generate Court Order Reply (Module 4.5)</span></h3>
            <div className="f" style={{ display: "grid", gap: 12 }}>
              <div>
                <label>From Processed Document (optional)</label>
                <select value={orderDocId} onChange={(e) => setOrderDocId(e.target.value)}>
                  <option value="">Use pasted order text below</option>
                  {readyDocs.map((d) => (
                    <option key={d.id} value={d.id}>{d.original_filename}</option>
                  ))}
                </select>
              </div>
              <div>
                <label>Court Order / Notice / FIR Text</label>
                <textarea
                  rows={6}
                  value={orderText}
                  onChange={(e) => setOrderText(e.target.value)}
                  placeholder="Paste the court order, interim injunction notice, show-cause notice, or FIR text…"
                />
              </div>
              <div className="grid g2">
                <div>
                  <label>Respondent Name</label>
                  <input value={respondentName} onChange={(e) => setRespondentName(e.target.value)} placeholder="e.g., Ahmad Khan" />
                </div>
                <div>
                  <label>Respondent CNIC</label>
                  <input value={respondentCnic} onChange={(e) => setRespondentCnic(e.target.value)} placeholder="35201-1234567-1" />
                </div>
              </div>
              <div>
                <label>Counsel Name (optional)</label>
                <input value={counselName} onChange={(e) => setCounselName(e.target.value)} placeholder="Advocate High Court" />
              </div>
              <div>
                <label>Additional Factual Context (optional)</label>
                <textarea rows={3} value={additionalFacts} onChange={(e) => setAdditionalFacts(e.target.value)} placeholder="Key facts or defense timeline…" />
              </div>
              <button
                className="btn p"
                type="button"
                disabled={generatingReply || (!orderDocId && !orderText.trim())}
                onClick={() => void handleGenerateCourtReply()}
              >
                {generatingReply ? "Drafting Reply…" : "Generate Formal Draft Reply"}
              </button>
            </div>
          </Card>

          <div className="lai-stack">
            {!currentReply ? (
              <EmptyState title="No draft reply selected" text="Submit a court order or select a recent draft to preview and export as DOCX." />
            ) : (
              <Card>
                <h3>
                  <span>{currentReply.order_type.replace(/_/g, " ")}</span>
                  <div className="lai-actions">
                    <Pill tone={currentReply.verified ? "ok" : "w"}>
                      {currentReply.verified ? "Citations Verified" : "Review Warnings"}
                    </Pill>
                    <a
                      className="btn p"
                      href={`/api/ai-backend/court-order/${encodeURIComponent(currentReply.id)}/docx`}
                      download
                    >
                      Download DOCX
                    </a>
                  </div>
                </h3>
                <p className="mut" style={{ marginBottom: 8 }}>
                  <b>Procedure:</b> {currentReply.applicable_procedure}
                  {currentReply.response_deadline ? ` · Deadline: ${currentReply.response_deadline}` : ""}
                </p>
                {currentReply.citation_warnings?.length ? (
                  <div className="lai-disclaimer" style={{ marginBottom: 10 }}>
                    {currentReply.citation_warnings.join(" | ")}
                  </div>
                ) : null}
                <div className="lai-pre">{currentReply.draft_reply_md}</div>
                <div className="lai-disclaimer" style={{ marginTop: 12 }}>{currentReply.disclaimer}</div>
              </Card>
            )}

            {recentReplies.length > 0 ? (
              <Card>
                <h3><span>Recent Draft Replies</span></h3>
                {recentReplies.slice(0, 5).map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    className={`row lai-doc-item ${currentReply?.id === r.id ? "on" : ""}`}
                    style={{ marginBottom: 8 }}
                    onClick={() => setCurrentReply(r)}
                  >
                    <div className="g">
                      <p>{r.order_type.replace(/_/g, " ")}</p>
                      <small className="mut">{r.issuing_court || r.applicable_procedure}</small>
                    </div>
                    <Pill tone={r.verified ? "ok" : "w"}>{r.verified ? "Verified" : "Draft"}</Pill>
                  </button>
                ))}
              </Card>
            ) : null}
          </div>
        </div>
      ) : null}

      {tab === "explainability" ? (
        <div className="lai-stack">
          {analyticsSummary ? (
            <div className="grid g4">
              <div className="card stat"><span>AI Documents</span><b>{analyticsSummary.total_documents}</b></div>
              <div className="card stat"><span>Analyzed Cases</span><b>{analyticsSummary.analyzed_documents}</b></div>
              <div className="card stat"><span>Corpus Authorities</span><b>{analyticsSummary.total_corpus_chunks}</b></div>
              <div className="card stat">
                <span>Avg Outcome Score</span>
                <b>{analyticsSummary.average_success_probability != null ? `${analyticsSummary.average_success_probability}%` : "—"}</b>
              </div>
            </div>
          ) : null}

          <div className="lai-split">
            <Card>
              <h3><span>Run XGBoost + SHAP Attribution (Module 4.6)</span></h3>
              <div className="f" style={{ display: "grid", gap: 12 }}>
                <div>
                  <label>Analyze Extracted Document (optional)</label>
                  <select value={explainDocId} onChange={(e) => setExplainDocId(e.target.value)}>
                    <option value="">Use manual case summary below</option>
                    {readyDocs.map((d) => (
                      <option key={d.id} value={d.id}>{d.original_filename}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label>Case Summary / Facts</label>
                  <textarea
                    rows={6}
                    value={explainSummary}
                    onChange={(e) => setExplainSummary(e.target.value)}
                    placeholder="Describe facts, invoked statutes (e.g., Order XXXIX CPC, Section 42 Specific Relief Act), court, and relief sought…"
                  />
                </div>
                <button
                  className="btn p"
                  type="button"
                  disabled={explaining || (!explainDocId && !explainSummary.trim())}
                  onClick={() => void handleExplain()}
                >
                  {explaining ? "Computing SHAP Values…" : "Compute SHAP Explanation"}
                </button>
              </div>
            </Card>

            <div className="lai-stack">
              {!currentExplain ? (
                <EmptyState title="No SHAP report yet" text="Select a document or enter case facts to inspect the top 5 outcome drivers." />
              ) : (
                <Card>
                  <h3>
                    <span>Outcome Prediction & SHAP Drivers</span>
                    <Pill tone={statusTone(currentExplain.risk_band)}>{currentExplain.risk_band}</Pill>
                  </h3>
                  <div className="lai-prob-box">
                    <b>{currentExplain.predicted_probability}%</b>
                    <span className="mut">XGBoost alignment score (SHAP base log-odds: {currentExplain.base_value})</span>
                  </div>
                  <p style={{ marginBottom: 14 }}>{currentExplain.plain_english_explanation}</p>

                  <h4 style={{ marginBottom: 8 }}>Top 5 SHAP Feature Contributions</h4>
                  {currentExplain.top_contributions.map((item) => {
                    const widthPct = Math.min(100, Math.max(6, item.impact_percent));
                    return (
                      <div key={item.feature} className="lai-shap-row">
                        <div className="lai-shap-head">
                          <span>
                            <b>{item.label}</b> <small className="mut">(score {Math.round(item.feature_value * 100)}%)</small>
                          </span>
                          <Pill tone={item.direction === "positive" ? "ok" : "w"}>
                            {item.shap_value >= 0 ? "+" : ""}
                            {item.shap_value.toFixed(3)} ({item.impact_percent}%)
                          </Pill>
                        </div>
                        <div className="lai-shap-track">
                          <div
                            className={`lai-shap-fill ${item.direction === "positive" ? "pos" : "neg"}`}
                            style={{ width: `${widthPct}%` }}
                          />
                        </div>
                        <small className="mut">{item.description}</small>
                      </div>
                    );
                  })}
                  <div className="lai-disclaimer" style={{ marginTop: 14 }}>{currentExplain.disclaimer}</div>
                </Card>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
