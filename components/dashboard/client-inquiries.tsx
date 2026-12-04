"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fetchJson, postJson } from "./client";
import { InboxMailList } from "./inbox-mail-list";
import { RichTextEditor } from "./rich-text-editor";
import { sanitizeHtml } from "./sanitize";
import { readArray, type JsonRecord } from "./types";

type InquiryItem = {
  id: string;
  title: string;
  description: string;
  status: string;
  proposalType: string;
  createdAt: string;
  recipientName: string;
  recipientEmail: string;
  practiceArea: string;
  budget: string;
  urgency: string;
  channel: string;
};

type QuoteItem = {
  id: string;
  title: string;
  feeType: string;
  amount: number;
  options: string[];
  message: string;
  status: string;
  createdAt: string;
  lawyerName: string;
};

type ContactOption = {
  id: string;
  name: string;
  company: string;
  email: string;
  source: string;
  mail: boolean;
};

const FILTERS = ["All", "New", "Quoted", "Accepted", "Sent"];
const FILTER_TYPES = ["All types", "New", "Quoted", "Accepted", "Sent", "Inquiry", "Quote", "Proposal", "Engagement letter", "Query", "Documents"];
const PROPOSAL_TYPES = ["proposal", "engagement letter", "query"] as const;
const PROPOSAL_LABELS: Record<(typeof PROPOSAL_TYPES)[number], string> = {
  proposal: "Proposal",
  "engagement letter": "Engagement letter",
  query: "Query",
};
const MAIL_OPTIONS = [
  { id: "support", name: "Support team", source: "Email" },
  { id: "admin", name: "Admin team", source: "Email" },
  { id: "company", name: "Company office", source: "Email" },
];

function text(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : typeof value === "number" ? String(value) : fallback;
}

function asInquiry(record: JsonRecord): InquiryItem {
  return {
    id: text(record.id),
    title: text(record.title),
    description: text(record.description),
    status: text(record.status, "New"),
    proposalType: text(record.proposalType, "query") || "query",
    createdAt: text(record.createdAt),
    recipientName: text(record.recipientName),
    recipientEmail: text(record.recipientEmail),
    practiceArea: text(record.practiceArea),
    budget: text(record.budget),
    urgency: text(record.urgency),
    channel: text(record.channel, "lawyer"),
  };
}

function asQuote(record: JsonRecord): QuoteItem {
  return {
    id: text(record.id),
    title: text(record.title),
    feeType: text(record.feeType),
    amount: Number(record.amount) || 0,
    options: readArray<string>(record.options),
    message: text(record.message),
    status: text(record.status, "Sent"),
    createdAt: text(record.createdAt),
    lawyerName: text(record.lawyerName, "Lawyer"),
  };
}

function Chevron() {
  return <svg className="ch" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>;
}

export function ClientInquiriesView() {
  const [inquiries, setInquiries] = useState<InquiryItem[]>([]);
  const [quotes, setQuotes] = useState<QuoteItem[]>([]);
  const [contacts, setContacts] = useState<ContactOption[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [filter, setFilter] = useState("All");
  const [typeFilter, setTypeFilter] = useState("All types");
  const [heldFilter, setHeldFilter] = useState("");
  const [company, setCompany] = useState("");
  const [recipientId, setRecipientId] = useState("");
  const [recipientOpen, setRecipientOpen] = useState(false);
  const [draftOpen, setDraftOpen] = useState(false);
  const [typeOpen, setTypeOpen] = useState(false);
  const [proposalType, setProposalType] = useState<(typeof PROPOSAL_TYPES)[number]>("query");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const holdTimer = useRef<number | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const draft = window.sessionStorage.getItem("smart_attorney_ai_report_draft");
        if (draft) {
          setTitle((prev) => prev || "AI Legal Analysis Report Consultation");
          setDescription((prev) => prev || draft);
          setDraftOpen(true);
          window.sessionStorage.removeItem("smart_attorney_ai_report_draft");
        }
      } catch {
        // ignore storage errors
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const load = useCallback(async () => {
    try {
      const [inquiryData, quoteData, conversationData, contactData] = await Promise.all([
        fetchJson<JsonRecord>("/api/client/inquiries", { cache: "no-store" }),
        fetchJson<JsonRecord>("/api/client/quotes", { cache: "no-store" }),
        fetchJson<JsonRecord>("/api/chat/conversations", { cache: "no-store" }),
        fetchJson<JsonRecord>("/api/appointments/contacts", { cache: "no-store" }),
      ]);
      const loaded = readArray<JsonRecord>(inquiryData.inquiries).map(asInquiry);
      const names = new Map(
        readArray<JsonRecord>(contactData.contacts).map((record) => [
          text(record.id),
          {
            name: text(record.name, text(record.email, "Lawyer")),
            company: text(record.firmName),
            email: text(record.email),
          },
        ])
      );
      const messaged = readArray<JsonRecord>(conversationData.conversations)
        .filter((record) => record.kind !== "ai" && Boolean(text(record.lastMessagePreview).trim()))
        .map((record) => {
          const id = text(record.peerId);
          const known = names.get(id);
          return {
            id,
            name: known?.name || text(record.title, "Lawyer"),
            company: known?.company || "",
            email: known?.email || "",
            source: "Messages",
            mail: false,
          };
        })
        .filter((item) => Boolean(item.id));
      setInquiries(loaded);
      setQuotes(readArray<JsonRecord>(quoteData.quotes).map(asQuote));
      setContacts([
        ...messaged,
        ...MAIL_OPTIONS.map((item) => ({ ...item, company: "", email: "", mail: true })),
      ]);
      setSelectedId((current) => (loaded.some((item) => item.id === current) ? current : loaded[0]?.id || ""));
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load inquiries");
    }
  }, []);

  useEffect(() => { void Promise.resolve().then(() => load()); }, [load]);
  useEffect(() => () => { if (holdTimer.current) window.clearTimeout(holdTimer.current); }, []);
  useEffect(() => {
    if (!draftOpen) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") setDraftOpen(false); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [draftOpen]);

  const selected = inquiries.find((item) => item.id === selectedId) || inquiries[0] || null;
  const selectedRecipient = contacts.find((item) => item.id === recipientId);
  const companies = useMemo(() => [...new Set(inquiries.map((item) => item.recipientName).filter(Boolean))].sort(), [inquiries]);
  const counts = {
    New: inquiries.filter((item) => item.status === "New").length,
    Quoted: quotes.filter((item) => item.status === "Sent").length,
    Accepted: quotes.filter((item) => item.status === "Accepted").length,
    Total: inquiries.length,
  };
  const listProps = {
    role: "client" as const,
    status: filter,
    type: typeFilter,
    company: company || undefined,
    hideWhenEmpty: filter !== "All" || typeFilter !== "All types",
  };

  const startHold = (item: string) => {
    if (holdTimer.current) window.clearTimeout(holdTimer.current);
    holdTimer.current = window.setTimeout(() => setHeldFilter(item), 3000);
  };
  const stopHold = () => {
    if (holdTimer.current) { window.clearTimeout(holdTimer.current); holdTimer.current = null; }
  };

  const send = async () => {
    const clean = sanitizeHtml(description).replace(/<[^>]*>/g, "").trim();
    if (!selectedRecipient || !clean) return;
    setSending(true);
    try {
      await postJson("/api/client/inquiries", {
        recipientId: selectedRecipient.id,
        recipientName: selectedRecipient.name,
        recipientEmail: selectedRecipient.email,
        title: title.trim() || `${PROPOSAL_LABELS[proposalType]} · ${selected?.title || "New query"}`,
        description: sanitizeHtml(description),
        proposalType,
        channel: selectedRecipient.mail ? "email" : "lawyer",
      });
      setTitle("");
      setDescription("");
      setDraftOpen(false);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to send query");
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <div className="hero iq-hero">
        <div className="iq-hero-top">
          <span className="eyebrow">Inbox · my queries</span>
          <button className="btn p draft-btn" type="button" onClick={() => setDraftOpen(true)}>
            <svg className="draft-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z" />
            </svg>
            <span>Draft mail</span>
          </button>
        </div>
        <h1 style={{ marginTop: 12 }}>Inquiries &amp; quotes</h1>
        <p className="sub" style={{ maxWidth: 520 }}>Send a query, track replies, and review quotes from your lawyers.</p>
        <div className="mstats">
          <div><small>Open</small><b>{counts.New}</b></div>
          <div><small>Quotes</small><b>{counts.Quoted}</b></div>
          <div><small>Accepted</small><b>{counts.Accepted}</b></div>
          <div><small>Total</small><b>{counts.Total}</b></div>
        </div>
      </div>
      {error ? <div className="card empty"><p>{error}</p></div> : null}
      <div className="chips iq-chips">
        {FILTERS.map((item) => (
          <span className="chip-hold" key={item}>
            <button
              className={`chip ${filter === item ? "on" : ""}`.trim()}
              type="button"
              onClick={() => setFilter(item)}
              onPointerDown={() => startHold(item)}
              onPointerUp={stopHold}
              onPointerLeave={stopHold}
              onPointerCancel={stopHold}
            >{item}</button>
            {heldFilter === item ? (
              <button className="chip-clear" type="button" aria-label={`Clear ${item} filter`} onClick={() => { setFilter("All"); setHeldFilter(""); }}>×</button>
            ) : null}
          </span>
        ))}
        <select className="company-filter" value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)} aria-label="Filter by kind">
          {FILTER_TYPES.map((item) => <option value={item} key={item}>{item}</option>)}
        </select>
        <select className="company-filter" value={company} onChange={(event) => setCompany(event.target.value)} aria-label="Filter by recipient">
          <option value="">All recipients</option>
          {companies.map((item) => <option value={item} key={item}>{item}</option>)}
        </select>
      </div>
      {filter !== "All" || typeFilter !== "All types" ? (
        <div className="card">
          <InboxMailList {...listProps} title={`Results · ${filter === "All" ? typeFilter : filter}`} hideWhenEmpty={false} />
        </div>
      ) : (
        <>
          <div className="iq-stack">
            <div className="card">
              <InboxMailList {...listProps} title="Mail" kinds={["inquiry", "email"]} direction="out" />
            </div>
            <div className="card">
              <InboxMailList {...listProps} title="Documents" kinds={["documents"]} />
            </div>
            <div className="card">
              <InboxMailList {...listProps} title="Received quotes" kinds={["quote"]} direction="in" />
            </div>
            <div className="card">
              <InboxMailList {...listProps} title="Proposals" kinds={["quote"]} direction="out" />
            </div>
          </div>
          <div className="card" style={{ marginTop: 16 }}>
            <InboxMailList {...listProps} title="Recent sent proposal" kinds={["inquiry", "email"]} direction="out" status="Sent" />
          </div>
        </>
      )}
      {draftOpen ? (
        <div className="proposal-modal" role="dialog" aria-modal="true" aria-label="Draft mail" onClick={(event) => { if (event.target === event.currentTarget) setDraftOpen(false); }}>
          <div className="card qp proposal-card">
            <div className="proposal-head">
              <div><span className="eyebrow">Draft mail</span><h3>Proposal to</h3></div>
              <button className="btn" type="button" onClick={() => setDraftOpen(false)}>Close</button>
            </div>
            <label>Type</label>
            <div className={`dd ${typeOpen ? "open" : ""}`.trim()}>
              <button type="button" aria-haspopup="listbox" aria-expanded={typeOpen} onClick={() => setTypeOpen((value) => !value)}><span>{PROPOSAL_LABELS[proposalType]}</span><Chevron /></button>
              <ul role="listbox">
                {PROPOSAL_TYPES.map((item) => (
                  <li role="option" aria-selected={proposalType === item} key={item} onClick={() => { setProposalType(item); setTypeOpen(false); }}>
                    <span>{PROPOSAL_LABELS[item]}</span>
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l5 5L20 7" /></svg>
                  </li>
                ))}
              </ul>
            </div>
            <label>Recipient</label>
            <div className={`dd quote-recipient ${recipientOpen ? "open" : ""}`.trim()}>
              <button type="button" aria-haspopup="listbox" aria-expanded={recipientOpen} onClick={() => setRecipientOpen((value) => !value)}>
                <span>{selectedRecipient ? selectedRecipient.name : "Select a recipient"}</span><Chevron />
              </button>
              <ul role="listbox">
                {contacts.length ? contacts.map((item) => (
                  <li role="option" aria-selected={recipientId === item.id} key={item.id} onClick={() => { setRecipientId(item.id); setRecipientOpen(false); }}>
                    <span>{item.name}<small className="mut"> · {item.source}{item.company ? ` · ${item.company}` : ""}</small></span>
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l5 5L20 7" /></svg>
                  </li>
                )) : <li className="mut">Message a lawyer first to send them a query.</li>}
              </ul>
            </div>
            <label>Subject</label>
            <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="What is this about?" aria-label="Query subject" />
            <label>Message</label>
            <RichTextEditor value={description} onChange={setDescription} placeholder="Write the full message for the lawyer…" ariaLabel="Query message" />
            <div className="sum">
              <small>The client will see</small>
              <b>{PROPOSAL_LABELS[proposalType]} · {selectedRecipient?.name || "Select a recipient"}</b>
              <small className="sum-message" dangerouslySetInnerHTML={{ __html: sanitizeHtml(description) || "No message added." }} />
              <small>{selectedRecipient?.mail ? "Support · admin · company" : "Only lawyers you have messaged"}</small>
            </div>
            <button className="btn p wide" type="button" disabled={!selectedRecipient || !description.replace(/<[^>]*>/g, "").trim() || sending} onClick={() => void send()}>
              {sending ? "Sending…" : "Send mail →"}
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
