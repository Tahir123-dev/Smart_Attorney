"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { fetchJson, postJson } from "./client";
import { SectionHead } from "./ui";
import type { ChatPeer, Conversation, SessionUser } from "./types";

type CaseDocument = {
  id: string;
  name: string;
  type: string;
  size: number;
  url: string;
  purpose: string;
  uploadedBy: string;
  sharedWith: string[];
  createdAt: string;
};

type CasePerson = {
  id: string;
  name: string;
  role: string;
  image: string;
};

type CaseItem = {
  id?: string;
  title?: string;
  name?: string;
  caseTitle?: string;
  status?: string;
  progress?: number;
  lawyerName?: string;
  lawyer?: string;
  caseNumber?: string;
  number?: string;
  reference?: string;
  createdAt?: string;
  updatedAt?: string;
};

type CasesResponse = {
  cases?: CaseItem[];
};

type DocumentsResponse = {
  documents?: CaseDocument[];
  profile?: { id?: string };
};

type ChatDataResponse = {
  conversations?: Conversation[];
  peers?: ChatPeer[];
};

function errorMessage(error: unknown, fallback = ""): string {
  return error instanceof Error ? error.message : fallback;
}

function textOrDash(value: unknown): string {
  if (value === null || value === undefined) return "—";
  const text = String(value).trim();
  return text || "—";
}

function dateOrDash(value: unknown): string {
  const raw = textOrDash(value);
  if (raw === "—") return raw;
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? raw : date.toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" });
}

function statusTone(status: string): string {
  const value = status.toLowerCase();
  if (/(confirm|completed|complete|approved|active|paid|verified|progress)/.test(value)) return "ok";
  if (/(pending|awaiting|action|due|cancel|draft)/.test(value)) return "w";
  return "";
}

function caseTitle(item: CaseItem): string {
  return textOrDash(item.title || item.name || item.caseTitle);
}

function caseSubtitle(item: CaseItem): string {
  const reference = String(item.caseNumber || item.number || item.reference || "");
  const lawyer = String(item.lawyerName || item.lawyer || "");
  const opened = item.createdAt ? `opened ${dateOrDash(item.createdAt)}` : item.updatedAt ? `updated ${dateOrDash(item.updatedAt)}` : "";
  return [reference, lawyer, opened].filter(Boolean).join(" · ") || "—";
}

function formatBytes(size?: number): string {
  if (!Number.isFinite(size) || !size || size <= 0) return "";
  const units = ["B", "KB", "MB", "GB"];
  let value = size as number;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  return `${value >= 10 || index === 0 ? Math.round(value) : value.toFixed(1)} ${units[index]}`;
}

function fileKind(name?: string, type?: string) {
  const lower = String(name || "").toLowerCase();
  const ext = lower.includes(".") ? lower.split(".").pop() || "" : "";
  if (["zip", "rar", "7z", "tar", "gz"].includes(ext)) return { cls: "zip", ext: ext || "zip", label: "Archive" };
  if (["xlsx", "xls", "ods", "numbers"].includes(ext)) return { cls: "sheet", ext: ext.slice(0, 4), label: "Spreadsheet" };
  if (ext === "csv") return { cls: "csv", ext: "csv", label: "Spreadsheet" };
  if (ext === "pdf") return { cls: "pdf", ext: "pdf", label: "Document" };
  if (["doc", "docx", "rtf", "txt", "md"].includes(ext)) return { cls: "doc", ext: ext.slice(0, 4), label: "Document" };
  if (String(type || "").includes("video")) return { cls: "generic", ext: "vid", label: "Video" };
  if (String(type || "").includes("audio")) return { cls: "generic", ext: "aud", label: "Audio" };
  return { cls: "generic", ext: ext.slice(0, 4) || "file", label: "File" };
}

function documentUrl(document: CaseDocument): string {
  return `${document.url}?role=client`;
}

/* Scoped responsive layout — everything is prefixed with .cd-page so it
   never leaks into other pages. Mobile-first, then tablet / laptop / desktop. */
const PAGE_CSS = `
.cd-page { width: 100%; max-width: 1400px; margin: 0 auto; box-sizing: border-box; min-width: 0; }
.cd-page *, .cd-page *::before, .cd-page *::after { box-sizing: border-box; }
.cd-page .notice { margin: 0 0 16px; word-break: break-word; }

/* Two-column grid -> single column on small screens */
.cd-page .cases-layout { display: grid; grid-template-columns: 1fr; gap: 16px; align-items: start; width: 100%; }
.cd-page .cases-layout > .card { min-width: 0; width: 100%; padding: 16px; overflow: hidden; }
.cd-page .card h3 { margin: 0 0 12px; }

/* Generic rows */
.cd-page .row { display: flex; align-items: flex-start; gap: 12px; padding: 12px 0; border-bottom: 1px solid rgba(127,127,127,.15); min-width: 0; }
.cd-page .row:last-child { border-bottom: 0; }
.cd-page .row .g { flex: 1 1 auto; min-width: 0; }
.cd-page .row .g p { margin: 0 0 4px; font-weight: 600; overflow-wrap: anywhere; }
.cd-page .row .g small { display: block; overflow-wrap: anywhere; line-height: 1.4; }
.cd-page .row .pill { flex: 0 0 auto; white-space: nowrap; align-self: center; }
.cd-page .bar { margin-top: 8px; width: 100%; }

/* Document rows */
.cd-page .doc-row { display: grid; grid-template-columns: auto minmax(0, 1fr); grid-template-areas: "check body" "check actions"; column-gap: 12px; row-gap: 10px; }
.cd-page .doc-row > input[type="checkbox"] { grid-area: check; margin-top: 4px; width: 18px; height: 18px; flex: 0 0 auto; }
.cd-page .doc-row > .g { grid-area: body; }
.cd-page .doc-row > .doc-actions { grid-area: actions; display: flex; flex-wrap: wrap; align-items: flex-start; gap: 8px; position: relative; }
.cd-page .case-doc-preview { display: block; width: 100%; max-width: 100%; max-height: 260px; object-fit: contain; margin-top: 8px; border-radius: 8px; background: rgba(127,127,127,.08); }
.cd-page .case-doc-banner { display: flex; align-items: center; gap: 10px; margin-top: 8px; padding: 10px; border-radius: 8px; max-width: 100%; min-width: 0; text-decoration: none; }
.cd-page .case-doc-thumb { flex: 0 0 auto; }
.cd-page .case-doc-info { display: flex; flex-direction: column; min-width: 0; }
.cd-page .case-doc-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cd-page .case-doc-shared { margin-top: 8px; font-size: .9em; overflow-wrap: anywhere; }

/* Share dropdown */
.cd-page .case-doc-share { position: relative; }
.cd-page .case-doc-share > summary { cursor: pointer; list-style: none; }
.cd-page .case-doc-share-menu { position: absolute; z-index: 20; left: 0; top: calc(100% + 6px); display: flex; flex-direction: column; gap: 8px; width: max-content; min-width: 200px; max-width: min(300px, 80vw); max-height: 280px; overflow-y: auto; padding: 12px; border-radius: 10px; background: var(--card, #fff); box-shadow: 0 8px 24px rgba(0,0,0,.15); }
.cd-page .case-doc-share-menu label { display: flex; align-items: center; gap: 8px; overflow-wrap: anywhere; }

/* People block */
.cd-page .case-doc-people-block { margin-top: 8px; }
.cd-page .case-doc-people { display: grid; grid-template-columns: 1fr; gap: 8px; margin-top: 10px; }
.cd-page .case-doc-person { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 8px 10px; border-radius: 8px; min-width: 0; border: 1px solid rgba(127,127,127,.15); }
.cd-page .case-doc-person label { display: flex; align-items: center; gap: 10px; min-width: 0; flex: 1 1 auto; cursor: pointer; }
.cd-page .case-doc-person label > span:last-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cd-page .case-doc-person .av { flex: 0 0 auto; width: 32px; height: 32px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; overflow: hidden; }
.cd-page .case-doc-person .av img { width: 100%; height: 100%; object-fit: cover; }
.cd-page .case-doc-person > button { flex: 0 0 auto; white-space: nowrap; }

/* Bulk bar */
.cd-page .case-doc-bulk { display: flex; flex-direction: column; align-items: stretch; gap: 8px; margin-top: 14px; }
.cd-page .case-doc-bulk .sp { flex: 1 1 auto; }
.cd-page .case-doc-bulk .btn { width: 100%; text-align: center; }
.cd-page .case-doc-status { margin-top: 10px; min-height: 1.2em; overflow-wrap: anywhere; }

/* Small phones: menu opens to the right edge so it stays on screen */
@media (max-width: 420px) {
  .cd-page .cases-layout > .card { padding: 12px; }
  .cd-page .case-doc-share-menu { left: auto; right: 0; }
}

/* Tablet */
@media (min-width: 600px) {
  .cd-page .doc-row { grid-template-columns: auto minmax(0, 1fr) auto; grid-template-areas: "check body actions"; }
  .cd-page .doc-row > .doc-actions { flex-direction: column; align-items: stretch; }
  .cd-page .case-doc-share-menu { left: auto; right: 0; }
  .cd-page .case-doc-people { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .cd-page .case-doc-bulk { flex-direction: row; flex-wrap: wrap; align-items: center; }
  .cd-page .case-doc-bulk .sp { flex-basis: 100%; }
  .cd-page .case-doc-bulk .btn { width: auto; flex: 1 1 auto; }
}

/* Laptop & desktop: side-by-side columns */
@media (min-width: 1024px) {
  .cd-page .cases-layout { grid-template-columns: minmax(0, 2fr) minmax(0, 3fr); gap: 20px; }
  .cd-page .cases-layout > .card { padding: 20px; }
  .cd-page .case-doc-bulk { flex-wrap: nowrap; }
  .cd-page .case-doc-bulk .sp { flex-basis: auto; }
  .cd-page .case-doc-bulk .btn { flex: 0 0 auto; }
}

/* Large screens */
@media (min-width: 1440px) {
  .cd-page .cases-layout { gap: 24px; }
  .cd-page .case-doc-people { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
.cd-page .doc-row > input[type="checkbox"],
.cd-page .case-doc-person input[type="checkbox"],
.cd-page .case-doc-share-menu input[type="checkbox"] {
  appearance: none;
  -webkit-appearance: none;
  display: grid;
  place-items: center;
  width: 1.05em;
  height: 1.05em;
  margin: 0;
  padding: 0;
  font-size: 13px;
  line-height: 1;
  flex: 0 0 auto;
  border: 1px solid rgba(232, 235, 244, .34);
  border-radius: .28em;
  background: transparent;
  cursor: pointer;
}
.cd-page .doc-row > input[type="checkbox"] { margin-top: 3px; }
.cd-page .doc-row > input[type="checkbox"]:checked,
.cd-page .case-doc-person input[type="checkbox"]:checked,
.cd-page .case-doc-share-menu input[type="checkbox"]:checked {
  border-color: rgba(232, 235, 244, .9);
  background: transparent;
}
.cd-page .doc-row > input[type="checkbox"]:checked::after,
.cd-page .case-doc-person input[type="checkbox"]:checked::after,
.cd-page .case-doc-share-menu input[type="checkbox"]:checked::after {
  content: "✓";
  color: #e8ebf4;
  font-size: .85em;
  line-height: 1;
  transform: translateY(.5px);
}
.cd-page .doc-row:has(input[type="checkbox"]:checked),
.cd-page .case-doc-person:has(input[type="checkbox"]:checked) {
  background: transparent;
  box-shadow: none;
}
`;

function useApiData<T>(url: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const live = useRef(true);
  const generation = useRef(0);

  const load = useCallback(async () => {
    const token = ++generation.current;
    try {
      const result = await fetchJson<T>(url, { cache: "no-store" });
      if (live.current && token === generation.current) {
        setData(result);
        setError("");
      }
    } catch (requestError) {
      if (live.current && token === generation.current) setError(errorMessage(requestError, "Unable to load data"));
    } finally {
      if (live.current && token === generation.current) setLoading(false);
    }
  }, [url]);

  useEffect(() => {
    live.current = true;
    void Promise.resolve().then(load);
    const timer = window.setInterval(() => { void load(); }, 15000);
    const refresh = () => { void load(); };
    window.addEventListener("focus", refresh);
    return () => {
      live.current = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [load]);

  return { data, error, loading, reload: load };
}

export function CasesDocumentsView({ user }: { user: SessionUser | null }) {
  const role = useMemo(() => (user?.role === "lawyer" || user?.role === "firm" ? "lawyer" : "client"), [user?.role]);
  const casesApi = useApiData<CasesResponse>("/api/cases");
  const documentsApi = useApiData<DocumentsResponse>(`/api/case-documents?role=${role}`);
  const reloadDocuments = documentsApi.reload;
  const [people, setPeople] = useState<CasePerson[]>([]);
  const [peopleLoading, setPeopleLoading] = useState(true);
  const [peopleError, setPeopleError] = useState("");
  const [selectedDocuments, setSelectedDocuments] = useState<Set<string>>(new Set());
  const [selectedPeople, setSelectedPeople] = useState<Set<string>>(new Set());
  const [menuDocumentId, setMenuDocumentId] = useState("");
  const [menuPeople, setMenuPeople] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const fileRef = useRef<HTMLInputElement | null>(null);

  const cases = Array.isArray(casesApi.data?.cases) ? casesApi.data.cases : [];
  const documents = Array.isArray(documentsApi.data?.documents) ? documentsApi.data.documents : [];
  const profileId = String(documentsApi.data?.profile?.id || "");

  const loadPeople = useCallback(async () => {
    try {
      const [conversationData, peerData] = await Promise.all([
        fetchJson<ChatDataResponse>(`/api/chat/conversations?role=${role}`, { cache: "no-store" }),
        fetchJson<ChatDataResponse>(`/api/chat/peers?role=${role}`, { cache: "no-store" }),
      ]);
      const conversationIds = [...new Set((Array.isArray(conversationData.conversations) ? conversationData.conversations : [])
        .filter((item) => item.kind !== "ai")
        .map((item) => String(item.peerId || ""))
        .filter(Boolean))];
      const byId = new Map((Array.isArray(peerData.peers) ? peerData.peers : []).map((peer) => [String(peer.id), peer]));
      const nextPeople = conversationIds.map((id) => {
        const peer = byId.get(id);
        return {
          id,
          name: String(peer?.name || id),
          role: String(peer?.role || ""),
          image: String(peer?.image || peer?.avatarUrl || ""),
        };
      });
      setPeople(nextPeople);
      setPeopleError("");
    } catch (requestError) {
      setPeopleError(errorMessage(requestError, "Unable to load contacts"));
    }
  }, [role]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(loadPeople).finally(() => { if (active) setPeopleLoading(false); });
    const timer = window.setInterval(() => { void loadPeople(); }, 15000);
    const refresh = () => { void loadPeople(); };
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [loadPeople]);

  const upload = useCallback(async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || []).filter((file) => file.size > 0);
    if (!files.length) return;
    setBusy(true);
    setStatus(`Uploading ${files.length} document${files.length === 1 ? "" : "s"}…`);
    try {
      const form = new FormData();
      files.forEach((file) => form.append("files", file, file.name));
      await fetchJson(`/api/case-documents?role=${role}`, { method: "POST", body: form, cache: "no-store" });
      await reloadDocuments();
      setStatus(`${files.length} document${files.length === 1 ? "" : "s"} uploaded`);
    } catch (requestError) {
      setStatus(errorMessage(requestError, "Upload failed"));
    } finally {
      if (fileRef.current) fileRef.current.value = "";
      setBusy(false);
    }
  }, [role, reloadDocuments]);

  const share = useCallback(async (documentIds: string[], personIds: string[], all = false) => {
    if (!personIds.length) {
      setStatus("Choose at least one person first");
      return;
    }
    setBusy(true);
    setStatus("Updating access…");
    try {
      await postJson(`/api/case-documents/share?role=${role}`, {
        documentIds: all ? "all" : documentIds,
        profileIds: personIds,
        mode: "add",
      });
      await reloadDocuments();
      setSelectedDocuments(new Set());
      setSelectedPeople(new Set());
      setMenuPeople(new Set());
      setStatus(`Access updated for ${personIds.length} person${personIds.length === 1 ? "" : "s"}`);
    } catch (requestError) {
      setStatus(errorMessage(requestError, "Unable to share documents"));
    } finally {
      setBusy(false);
    }
  }, [role, reloadDocuments]);

  const toggleDocument = useCallback((id: string) => {
    setSelectedDocuments((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const togglePerson = useCallback((id: string) => {
    setSelectedPeople((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const toggleMenuPerson = useCallback((id: string) => {
    setMenuPeople((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const personName = useCallback((id: string) => people.find((person) => person.id === id)?.name || id, [people]);

  return (
    <div className="cd-page">
      <style>{PAGE_CSS}</style>
      <SectionHead
        title="Cases & documents"
        sub="Everything about your matters in one place."
        action={
          <>
            <button className="btn p" type="button" disabled={busy} onClick={() => fileRef.current?.click()}>Upload document</button>
            <input ref={fileRef} type="file" multiple hidden onChange={(event) => void upload(event)} />
          </>
        }
      />
      {casesApi.error || documentsApi.error || peopleError ? <p className="notice">{[casesApi.error, documentsApi.error, peopleError].filter(Boolean).join(" ")}</p> : null}
      <div className="grid g2 cases-layout">
        <div className="card">
          <h3>Cases</h3>
          {casesApi.loading ? <p className="mut">Loading cases…</p> : cases.length ? cases.map((item, index) => {
            const status = String(item.status || "");
            const progress = typeof item.progress === "number" && Number.isFinite(item.progress) ? Math.min(100, Math.max(0, item.progress)) : null;
            return (
              <div className="row" key={String(item.id || index)}>
                <div className="g">
                  <p>{caseTitle(item)}</p>
                  <small>{caseSubtitle(item)}</small>
                  {progress !== null ? <div className="bar"><i style={{ width: `${progress}%` }} /></div> : null}
                </div>
                {status ? <span className={`pill ${statusTone(status)}`.trim()}>{status}</span> : null}
              </div>
            );
          }) : <p className="empty">No cases yet</p>}
        </div>
        <div className="card">
          <h3>Documents</h3>
          {documentsApi.loading ? <p className="mut">Loading documents…</p> : documents.length ? documents.map((document) => {
            const kind = fileKind(document.name, document.type);
            const size = formatBytes(document.size);
            const canShare = document.uploadedBy === profileId;
            const sharedNames = document.sharedWith.map(personName);
            const preview = document.type.startsWith("image/")
              ? <img className="case-doc-preview" src={documentUrl(document)} alt={document.name} loading="lazy" />
              : document.type.startsWith("video/")
                ? <video className="case-doc-preview" src={documentUrl(document)} preload="metadata" playsInline controls />
                : (
                  <a className="case-doc-banner" href={documentUrl(document)} target="_blank" rel="noopener">
                    <span className={`case-doc-thumb ${kind.cls}`}>{kind.ext}</span>
                    <span className="case-doc-info">
                      <span className="case-doc-name">{document.name}</span>
                      <span className="case-doc-desc">{size ? `${kind.label} · ${size}` : kind.label}</span>
                    </span>
                  </a>
                );
            return (
              <div className="row doc-row" key={document.id}>
                <input type="checkbox" aria-label={`Select ${document.name}`} checked={selectedDocuments.has(document.id)} onChange={() => toggleDocument(document.id)} />
                <div className="g">
                  <p>{document.name}</p>
                  <small>{[size ? `${kind.label} · ${size}` : kind.label, dateOrDash(document.createdAt), document.uploadedBy === profileId ? "Uploaded by you" : ""].filter(Boolean).join(" · ")}</small>
                  {preview}
                  <div className="case-doc-shared">Access: {sharedNames.length ? sharedNames.join(", ") : "Only me"}</div>
                </div>
                <div className="doc-actions">
                  <a className="btn" href={documentUrl(document)} target="_blank" rel="noopener">Open</a>
                  {canShare ? (
                    <details
                      className="case-doc-share"
                      open={menuDocumentId === document.id}
                      onToggle={(event) => {
                        if (event.currentTarget.open) {
                          setMenuDocumentId(document.id);
                          setMenuPeople(new Set());
                        } else if (menuDocumentId === document.id) {
                          setMenuDocumentId("");
                          setMenuPeople(new Set());
                        }
                      }}
                    >
                      <summary className="btn">Share</summary>
                      <div className="case-doc-share-menu">
                        {people.length ? people.map((person) => (
                          <label key={person.id}>
                            <input type="checkbox" checked={menuPeople.has(person.id)} onChange={() => toggleMenuPerson(person.id)} />
                            {person.name}
                          </label>
                        )) : <span className="mut">No contacts</span>}
                        <button type="button" className="btn" disabled={busy || !menuPeople.size} onClick={() => void share([document.id], [...menuPeople])}>Give access</button>
                      </div>
                    </details>
                  ) : null}
                </div>
              </div>
            );
          }) : <p className="empty">No documents yet</p>}
          <div className="case-doc-people-block">
            <h3 style={{ marginTop: 18 }}>People you can share with</h3>
            <p className="mut">These are the people with existing chat threads in Messages.</p>
            <div className="case-doc-people">
              {peopleLoading ? <p className="mut">Loading contacts…</p> : people.length ? people.map((person) => (
                <div className="case-doc-person" key={person.id}>
                  <label>
                    <input type="checkbox" checked={selectedPeople.has(person.id)} onChange={() => togglePerson(person.id)} />
                    <span className="av">{person.image ? <img src={person.image} alt="" /> : (person.name || "?").slice(0, 1).toUpperCase()}</span>
                    <span>{person.name}</span>
                  </label>
                  <button type="button" className="btn" disabled={busy} title="Give this person access to all your documents" onClick={() => void share([], [person.id], true)}>All docs</button>
                </div>
              )) : <p className="empty">No message contacts yet</p>}
            </div>
            <div className="case-doc-bulk">
              <span className="sp">{selectedDocuments.size} document{selectedDocuments.size === 1 ? "" : "s"} · {selectedPeople.size} person{selectedPeople.size === 1 ? "" : "s"} selected</span>
              <button className="btn" type="button" disabled={busy || !selectedDocuments.size || !selectedPeople.size} onClick={() => void share([...selectedDocuments], [...selectedPeople])}>Share selected documents</button>
              <button className="btn" type="button" disabled={busy || !selectedPeople.size} onClick={() => void share([], [...selectedPeople], true)}>Give all documents</button>
            </div>
            <div className="case-doc-status">{status}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
