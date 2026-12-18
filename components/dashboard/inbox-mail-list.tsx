"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { fetchJson } from "./client";
import { readArray, type JsonRecord } from "./types";
import { sanitizeHtml } from "./sanitize";
import { createZip, downloadBlob } from "./zip";

type MailAttachment = { kind?: string; count?: number };

type MailItem = {
  id: string;
  kind: string;
  direction: "in" | "out";
  senderId: string;
  senderName: string;
  senderEmail: string;
  senderImage: string;
  subject: string;
  preview: string;
  status: string;
  proposalType: string;
  company: string;
  createdAt: string;
  attachments: MailAttachment[];
  attachmentTotal: number;
  documentIds: string[];
  meta: JsonRecord;
};

const PAGE_SIZE = 5;
const AVATAR_COLORS = ["#6d5efc", "#2f80ed", "#0f9b8e", "#d97706", "#be185d", "#7c3aed", "#2563eb", "#b45309"];
const KIND_LABEL: Record<string, string> = {
  inquiry: "Inquiry",
  quote: "Proposal / quote",
  documents: "Shared documents",
  email: "Email query",
};
const PROPOSAL_LABEL: Record<string, string> = {
  proposal: "Proposal",
  "engagement letter": "Engagement letter",
  query: "Query",
};

function text(value: unknown, fallback = ""): string {
  return typeof value === "string" || typeof value === "number" ? String(value) : fallback;
}

function initials(value: unknown): string {
  const parts = text(value).trim().split(/\s+/).filter(Boolean);
  return parts.slice(0, 2).map((part) => part[0] || "").join("").toUpperCase() || "?";
}

function avatarColor(value: unknown): string {
  const name = text(value, "?");
  let hash = 0;
  for (let index = 0; index < name.length; index += 1) hash = (hash * 31 + name.charCodeAt(index)) >>> 0;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

function mailDate(value: unknown): string {
  const date = new Date(text(value));
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function asMailItem(value: JsonRecord): MailItem {
  return {
    id: text(value.id),
    kind: text(value.kind),
    direction: value.direction === "out" ? "out" : "in",
    senderId: text(value.senderId),
    senderName: text(value.senderName, "Smart Attorney"),
    senderEmail: text(value.senderEmail),
    senderImage: text(value.senderImage),
    subject: text(value.subject, "Message"),
    preview: text(value.preview),
    status: text(value.status),
    proposalType: text(value.proposalType),
    company: text(value.company),
    createdAt: text(value.createdAt),
    attachments: readArray<JsonRecord>(value.attachments).map((attachment) => ({
      kind: text(attachment.kind, "file"),
      count: Number(attachment.count) || 0,
    })),
    attachmentTotal: Number(value.attachmentTotal) || 0,
    documentIds: readArray<string>(value.documentIds),
    meta: value.meta && typeof value.meta === "object" ? (value.meta as JsonRecord) : {},
  };
}

function Paperclip() {
  return (
    <svg className="mail-clip" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M21.4 11.6 12.5 20.5a5.5 5.5 0 0 1-7.8-7.8l9.2-9.2a3.7 3.7 0 0 1 5.2 5.2l-9.2 9.2a1.9 1.9 0 0 1-2.7-2.7l8.5-8.5" />
    </svg>
  );
}

function metaText(meta: JsonRecord, key: string, fallback = ""): string {
  return text(meta[key], fallback);
}

function money(value: unknown): string {
  const amount = typeof value === "number" ? value : Number(value) || 0;
  return `$${Math.round(amount).toLocaleString("en-US")}`;
}

type InboxMailListProps = {
  role: "lawyer" | "client";
  title?: string;
  kinds?: string[];
  direction?: "in" | "out";
  status?: string;
  type?: string;
  company?: string;
  compact?: boolean;
  hideWhenEmpty?: boolean;
  onSelect?: (item: MailItem) => void;
};

export function InboxMailList({
  role,
  title,
  kinds,
  direction,
  status,
  type,
  company,
  compact = false,
  hideWhenEmpty = false,
  onSelect,
}: InboxMailListProps) {
  const [items, setItems] = useState<MailItem[]>([]);
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [selectedId, setSelectedId] = useState("");
  const [detail, setDetail] = useState<MailItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [downloading, setDownloading] = useState(false);

  const query = useMemo(() => {
    const params = new URLSearchParams({ role });
    if (kinds && kinds.length === 1) params.set("kind", kinds[0]);
    if (direction) params.set("direction", direction);
    if (status && status !== "All") params.set("status", status);
    if (type && type !== "All types") params.set("type", type);
    if (company && company !== "All companies") params.set("company", company);
    return params.toString();
  }, [role, kinds, direction, status, type, company]);

  const load = useCallback(async () => {
    try {
      const data = await fetchJson<JsonRecord>(`/api/dashboard/inbox?${query}`, { cache: "no-store" });
      let loaded = readArray<JsonRecord>(data.items).map(asMailItem);
      if (kinds && kinds.length > 1) loaded = loaded.filter((item) => kinds.includes(item.kind));
      setItems(loaded);
      setVisible(PAGE_SIZE);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load mail");
    } finally {
      setLoading(false);
    }
  }, [query, kinds]);

  useEffect(() => { void Promise.resolve().then(() => load()); }, [load]);

  useEffect(() => {
    if (!detail) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") setDetail(null); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [detail]);

  const shown = useMemo(() => items.slice(0, compact ? PAGE_SIZE : visible), [items, compact, visible]);
  const unread = useMemo(() => items.filter((item) => item.direction === "in" && item.status === "New").length, [items]);

  const downloadAll = async () => {
    if (!detail || !detail.documentIds.length || downloading) return;
    setDownloading(true);
    try {
      const files = await Promise.all(detail.documentIds.map(async (id) => {
        const response = await fetch(`/api/chat/files/${id}?role=${role}`, { credentials: "same-origin" });
        if (!response.ok) throw new Error(`Unable to download document ${id}`);
        const disposition = response.headers.get("content-disposition") || "";
        const match = disposition.match(/filename="?([^";]+)"?/i);
        const name = match?.[1] || `document-${id}`;
        return { name, data: new Uint8Array(await response.arrayBuffer()) };
      }));
      downloadBlob(createZip(files), "documents.zip");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to download documents");
    } finally {
      setDownloading(false);
    }
  };

  if (hideWhenEmpty && !loading && !error && !items.length) return null;

  return (
    <section className="mail-inbox" aria-label={title || "Inbox"}>
      <div className="mail-inbox-head">
        <div>
          <span className="eyebrow">{direction === "out" ? "Sent · newest first" : "Inbox · newest first"}</span>
          <h3>{title || "Mail & documents"} {unread ? <span className="mail-unread">{unread} new</span> : null}</h3>
        </div>
        <button className="btn" type="button" onClick={() => void load()} aria-label={`Refresh ${title || "inbox"}`}>Refresh</button>
      </div>
      {loading ? <div className="mail-empty">Loading…</div> : null}
      {error ? <div className="mail-empty">{error}</div> : null}
      {!loading && !error && !items.length ? <div className="mail-empty">Nothing here for this filter.</div> : null}
      {shown.length ? (
        <div className="mail-list">
          {shown.map((item) => (
            <button
              type="button"
              className={`mail-row ${selectedId === item.id ? "on" : ""} ${item.direction === "out" ? "sent" : ""}`.trim()}
              key={item.id}
              onClick={() => {
                setSelectedId(item.id);
                setDetail(item);
                onSelect?.(item);
              }}
            >
              <span className={`mail-av ${item.senderImage ? "with-image" : ""}`} style={{ backgroundColor: avatarColor(item.senderName) }}>
                {item.senderImage ? <img src={item.senderImage} alt="" /> : initials(item.senderName)}
              </span>
              <span className="mail-body">
                <span className="mail-line">
                  <b>{item.direction === "out" ? `To: ${item.senderName}` : item.senderName}</b>
                  <time dateTime={item.createdAt}>{mailDate(item.createdAt)}</time>
                </span>
                <span className="mail-subject">
                  {item.subject}
                  {item.attachmentTotal ? <Paperclip /> : null}
                </span>
                <span className="mail-preview">{item.preview || "No preview"}</span>
                <span className="mail-meta">
                  <span className={`pill ${item.status === "Accepted" || item.status === "Sent" ? "ok" : item.status === "New" ? "w" : ""}`.trim()}>{item.status || "Sent"}</span>
                  {item.proposalType ? <span className="mail-att">{PROPOSAL_LABEL[item.proposalType] || item.proposalType}</span> : null}
                  {item.company ? <span className="mail-att">{item.company}</span> : null}
                  {item.attachments.map((attachment, index) => (
                    <span className="mail-att" key={`${attachment.kind || "file"}-${index}`}>{attachment.count} {attachment.kind || "file"}</span>
                  ))}
                </span>
              </span>
            </button>
          ))}
        </div>
      ) : null}
      {!compact && visible < items.length ? (
        <button className="btn wide mail-more" type="button" onClick={() => setVisible((value) => value + PAGE_SIZE)}>
          Load more ({items.length - visible} remaining)
        </button>
      ) : null}
      {detail ? (
        <div className="mail-modal" role="dialog" aria-modal="true" aria-label={detail.subject} onClick={(event) => { if (event.target === event.currentTarget) setDetail(null); }}>
          <div className="mail-modal-card">
            <div className="mail-modal-head">
              <div>
                <span className="eyebrow">{detail.kind === "quote" ? PROPOSAL_LABEL[detail.proposalType] || "Proposal" : KIND_LABEL[detail.kind] || "Message"}</span>
                <h3>{detail.subject}</h3>
              </div>
              <button className="btn" type="button" onClick={() => setDetail(null)}>Close</button>
            </div>
            <div className="mail-modal-from">
              <span className="mail-av" style={{ backgroundColor: avatarColor(detail.senderName) }}>{initials(detail.senderName)}</span>
              <div>
                <b>{detail.senderName}</b>
                <small>{detail.senderEmail || detail.status} · {mailDate(detail.createdAt)}</small>
              </div>
            </div>
            {detail.kind === "inquiry" ? (
              <>
                <p className="mail-modal-text">{metaText(detail.meta, "description", detail.preview) || "No message text."}</p>
                {detail.meta.hasReport === true && (
                  <a className="btn p" href={"/api/client/inquiries/report?inquiryId=" + encodeURIComponent(metaText(detail.meta, "recordId"))} download>
                    Download full AI report
                  </a>
                )}
                <div className="mail-detail-grid">
                  {detail.company || metaText(detail.meta, "company") ? <div><small>Company</small><b>{detail.company || metaText(detail.meta, "company")}</b></div> : null}
                  {metaText(detail.meta, "practiceArea") ? <div><small>Practice area</small><b>{metaText(detail.meta, "practiceArea")}</b></div> : null}
                  {metaText(detail.meta, "budget") ? <div><small>Budget</small><b>{metaText(detail.meta, "budget")}</b></div> : null}
                  {metaText(detail.meta, "urgency") ? <div><small>Urgency</small><b>{metaText(detail.meta, "urgency")}</b></div> : null}
                </div>
              </>
            ) : null}
            {detail.kind === "quote" ? (
              <>
                <div className="mail-quote-sum"><small>Proposal amount</small><b>{money(metaText(detail.meta, "amount"))}</b><small>{metaText(detail.meta, "feeType") || "fee"}</small></div>
                <div className="mail-modal-text" dangerouslySetInnerHTML={{ __html: sanitizeHtml(metaText(detail.meta, "message", detail.preview)) || "No note was added to this proposal." }} />
                {readArray<string>(detail.meta.options).length ? (
                  <div className="mail-detail-list">
                    {readArray<string>(detail.meta.options).map((option, index) => <span className="mail-att" key={`${option}-${index}`}>{option}</span>)}
                  </div>
                ) : null}
              </>
            ) : null}
            {detail.kind === "documents" ? (
              <>
                <p className="mail-modal-text">{detail.attachmentTotal} file{detail.attachmentTotal === 1 ? "" : "s"} shared in this message.</p>
                {readArray<string>(detail.meta.fileNames).length ? (
                  <div className="mail-detail-list">
                    {readArray<string>(detail.meta.fileNames).map((name, index) => <span className="mail-att" key={`${name}-${index}`}>{name}</span>)}
                  </div>
                ) : null}
              </>
            ) : null}
            {detail.kind === "email" ? (
              <p className="mail-modal-text">{metaText(detail.meta, "description", detail.preview) || "No message text."}</p>
            ) : null}
            {detail.documentIds.length ? (
              <div className="mail-documents">
                <div className="mail-documents-head">
                  <span className="eyebrow">Attachments</span>
                </div>
                <div className="mail-docs">
                  {detail.documentIds.map((id, index) => (
                    <a className="mail-doc" href={`/api/chat/files/${id}?role=${role}`} download target="_blank" rel="noreferrer" key={id}>
                      <Paperclip />
                      <span>Download document {detail.documentIds.length > 1 ? index + 1 : ""}</span>
                    </a>
                  ))}
                  <button className="mail-doc mail-doc-all" type="button" disabled={downloading} onClick={() => void downloadAll()}>
                    <Paperclip />
                    <span>{downloading ? "Preparing…" : "Download all (zip)"}</span>
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </section>
  );
}
