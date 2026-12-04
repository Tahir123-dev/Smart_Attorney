"use client";

import { useEffect, useMemo, useState } from "react";
import { fetchJson, postJson } from "./client";
import { RichTextEditor } from "./rich-text-editor";
import { sanitizeHtml } from "./sanitize";
import { Switch } from "./ui";
import { readArray, type JsonRecord } from "./types";

type Letter = {
  id: string;
  inquiryId: string;
  recipientId: string;
  recipientName: string;
  recipientCompany: string;
  recipientEmail: string;
  clientName: string;
  title: string;
  reference: string;
  feeType: string;
  amount: number;
  options: string[];
  message: string;
  proposalType: string;
  status: string;
  validDays: number;
  signatureRequired: boolean;
  reminderDays: number;
  signedAt: string;
  createdAt: string;
  updatedAt: string;
};

type ContactOption = { id: string; name: string; company: string; email: string; source: string };
type MatterOption = { id: string; title: string; clientName: string; company: string };

const PAGE_SIZE = 5;
const AVATAR_COLORS = ["#6d5efc", "#2f80ed", "#0f9b8e", "#d97706", "#be185d", "#7c3aed", "#2563eb", "#b45309"];
const FEE_LABELS = ["Fixed fee", "Hourly", "Retainer"];
const FEE_VALUES = ["fixed fee", "per hour", "monthly retainer"];
const STATUSES = ["All", "Sent", "Viewed", "Signed"];
const MANUAL_RECIPIENT = "__manual__";
const CUSTOM_MATTER = "__custom__";

function text(value: unknown, fallback = ""): string {
  return typeof value === "string" || typeof value === "number" ? String(value) : fallback;
}

function money(value: unknown): string {
  const amount = typeof value === "number" ? value : Number(value) || 0;
  return `$${Math.round(amount).toLocaleString("en-US")}`;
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

function plainText(value: string): string {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return String(value || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  }
  const template = document.createElement("template");
  template.innerHTML = sanitizeHtml(value);
  return (template.textContent || "").replace(/\s+/g, " ").trim();
}

function asLetter(value: JsonRecord): Letter {
  const amount = Number(value.amount);
  return {
    id: text(value.id),
    inquiryId: text(value.inquiryId),
    recipientId: text(value.recipientId),
    recipientName: text(value.recipientName),
    recipientCompany: text(value.recipientCompany),
    recipientEmail: text(value.recipientEmail),
    clientName: text(value.clientName),
    title: text(value.title),
    reference: text(value.reference),
    feeType: text(value.feeType, "fixed fee"),
    amount: Number.isFinite(amount) ? amount : 0,
    options: readArray<string>(value.options),
    message: text(value.message),
    proposalType: text(value.proposalType),
    status: text(value.status, "Sent"),
    validDays: Number(value.validDays) || 7,
    signatureRequired: value.signatureRequired !== false,
    reminderDays: Number(value.reminderDays) || 7,
    signedAt: text(value.signedAt),
    createdAt: text(value.createdAt),
    updatedAt: text(value.updatedAt),
  };
}

export function EngagementLettersView() {
  const [letters, setLetters] = useState<Letter[]>([]);
  const [contacts, setContacts] = useState<ContactOption[]>([]);
  const [matters, setMatters] = useState<MatterOption[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [filter, setFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [error, setError] = useState("");
  const [newOpen, setNewOpen] = useState(false);
  const [recipientId, setRecipientId] = useState("");
  const [recipientOpen, setRecipientOpen] = useState(false);
  const [matterId, setMatterId] = useState("");
  const [matterOpen, setMatterOpen] = useState(false);
  const [feeOpen, setFeeOpen] = useState(false);
  const [reminderOpen, setReminderOpen] = useState(false);
  const [manualName, setManualName] = useState("");
  const [manualEmail, setManualEmail] = useState("");
  const [matter, setMatter] = useState("");
  const [reference, setReference] = useState("");
  const [fee, setFee] = useState(0);
  const [amount, setAmount] = useState("1800");
  const [message, setMessage] = useState("");
  const [options, setOptions] = useState<boolean[]>([true, false, true]);
  const [signatureRequired, setSignatureRequired] = useState(true);
  const [reminderDays, setReminderDays] = useState(7);
  const [sending, setSending] = useState(false);
  const [updatingId, setUpdatingId] = useState("");

  const load = async () => {
    try {
      const [quoteData, peerData, inquiryData] = await Promise.all([
        fetchJson<JsonRecord>("/api/lawyer/quotes", { cache: "no-store" }),
        fetchJson<JsonRecord>("/api/chat/peers", { cache: "no-store" }),
        fetchJson<JsonRecord>("/api/lawyer/inquiries", { cache: "no-store" }),
      ]);
      const loaded = readArray<JsonRecord>(quoteData.quotes)
        .map(asLetter)
        .filter((item) => item.proposalType === "engagement letter" || /engagement letter/i.test(item.title));
      setLetters(loaded);

      const peers = readArray<JsonRecord>(peerData.peers).map((peer) => ({
        id: text(peer.id),
        name: text(peer.name, text(peer.email, "Contact")),
        company: text(peer.firmName),
        email: text(peer.email),
        source: "Chat",
      }));
      const loadedMatters = readArray<JsonRecord>(inquiryData.inquiries).map((item) => ({
        id: text(item.id),
        title: text(item.title, "Legal matter"),
        clientName: text(item.clientName),
        company: text(item.company),
      }));
      const fromMatters = loadedMatters.map((item) => ({
        id: item.id,
        name: item.clientName || item.company || "Client",
        company: item.company,
        email: text(readArray<JsonRecord>(inquiryData.inquiries).find((entry) => text(entry.id) === item.id)?.email),
        source: item.company || "Inquiry",
      }));
      const merged = new Map<string, ContactOption>();
      [...peers, ...fromMatters].forEach((item) => { if (item.id) merged.set(item.id, item); });
      setContacts([...merged.values()]);
      setMatters(loadedMatters);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load engagement letters");
    }
  };

  useEffect(() => { void Promise.resolve().then(() => load()); }, []);

  useEffect(() => {
    if (!selectedId) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") setSelectedId(""); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [selectedId]);

  const selectedRecipient = contacts.find((item) => item.id === recipientId);
  const selectedMatter = matters.find((item) => item.id === matterId);
  const detail = letters.find((item) => item.id === selectedId) || null;
  const counts = {
    Sent: letters.filter((item) => item.status === "Sent").length,
    Viewed: letters.filter((item) => item.status === "Viewed").length,
    Signed: letters.filter((item) => item.status === "Signed").length,
  };

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return letters.filter((item) => {
      if (filter !== "All" && item.status !== filter) return false;
      if (!query) return true;
      return [item.recipientName, item.clientName, item.title, item.reference, plainText(item.message)]
        .some((value) => text(value).toLowerCase().includes(query));
    });
  }, [letters, filter, search]);

  const shown = filtered.slice(0, visible);
  const summary = `${money(amount.replace(/\D/g, "") || 0)} ${FEE_VALUES[fee]}`;
  const recipientName = selectedRecipient?.name || manualName.trim();
  const recipientEmail = selectedRecipient?.email || manualEmail.trim();
  const activeMatter = selectedMatter?.title || matter.trim();
  const letterOptions = [
    options[0] ? "One revision round included" : "",
    options[1] ? "Free 15 min consultation" : "",
    options[2] ? "Client portal access included" : "",
  ].filter(Boolean);

  const reset = () => {
    setRecipientId("");
    setManualName("");
    setManualEmail("");
    setMatterId("");
    setMatter("");
    setReference("");
    setFee(0);
    setAmount("1800");
    setMessage("");
    setOptions([true, false, true]);
    setSignatureRequired(true);
    setReminderDays(7);
  };

  const sendLetter = async () => {
    if (!recipientName || !activeMatter || !Number(amount.replace(/\D/g, "") || 0)) return;
    setSending(true);
    try {
      await postJson("/api/lawyer/quotes", {
        inquiryId: selectedMatter?.id || "",
        recipientId: selectedRecipient?.id || "",
        recipientName,
        recipientCompany: selectedRecipient?.company || "",
        recipientEmail,
        title: activeMatter,
        reference: reference.trim(),
        feeType: FEE_VALUES[fee],
        amount: Number(amount.replace(/\D/g, "") || 0),
        message: message.trim(),
        proposalType: "engagement letter",
        options: letterOptions,
        validDays: 7,
        signatureRequired,
        reminderDays,
      });
      setNewOpen(false);
      reset();
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to send engagement letter");
    } finally {
      setSending(false);
    }
  };

  const updateStatus = async (id: string, status: string) => {
    setUpdatingId(id);
    try {
      const data = await postJson<{ quote?: JsonRecord }>("/api/lawyer/quotes", { id, status }, "PATCH");
      if (data.quote) {
        const updated = asLetter(data.quote);
        setLetters((current) => current.map((item) => (item.id === updated.id ? { ...item, ...updated } : item)));
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to update letter status");
    } finally {
      setUpdatingId("");
    }
  };

  return (
    <>
      <div className="hero letters-hero">
        <div className="iq-hero-top">
          <span className="eyebrow">Engagements · legal services</span>
          <button className="btn p draft-btn" type="button" onClick={() => setNewOpen(true)}>
            <svg className="draft-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z" />
            </svg>
            <span>New letter</span>
          </button>
        </div>
        <h1 style={{ marginTop: 12 }}>Engagement letters</h1>
        <p className="sub" style={{ maxWidth: 560 }}>Draft, send and track signatures on client engagement letters.</p>
        <div className="mstats">
          <div><small>Sent</small><b>{counts.Sent}</b></div>
          <div><small>Viewed</small><b>{counts.Viewed}</b></div>
          <div><small>Signed</small><b>{counts.Signed}</b></div>
          <div><small>Total</small><b>{letters.length}</b></div>
        </div>
      </div>
      {error ? <div className="card empty"><p>{error}</p></div> : null}
      <div className="letters-toolbar">
        <label className="letter-search">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>
          <input value={search} onChange={(event) => { setSearch(event.target.value); setVisible(PAGE_SIZE); }} placeholder="Search letters, clients, references…" aria-label="Search engagement letters" />
        </label>
        <div className="chips letter-chips">
          {STATUSES.map((item) => (
            <button className={`chip ${filter === item ? "on" : ""}`.trim()} type="button" key={item} onClick={() => { setFilter(item); setVisible(PAGE_SIZE); }}>{item}</button>
          ))}
        </div>
      </div>
      <div className="card">
        <section className="mail-inbox letters-inbox" aria-label="Engagement letters">
          <div className="mail-inbox-head">
            <div><span className="eyebrow">Letters · newest first</span><h3>{filter === "All" ? "All engagement letters" : `${filter} letters`}</h3></div>
            <button className="btn" type="button" onClick={() => void load()}>Refresh</button>
          </div>
          {shown.length ? (
            <div className="mail-list">
              {shown.map((item) => (
                <button type="button" className={`mail-row ${item.status === "Signed" ? "on" : ""}`.trim()} key={item.id} onClick={() => setSelectedId(item.id)}>
                  <span className="mail-av" style={{ backgroundColor: avatarColor(item.recipientName) }}>{initials(item.recipientName)}</span>
                  <span className="mail-body">
                    <span className="mail-line">
                      <b>To: {item.recipientName || item.clientName || "Client"}</b>
                      <time dateTime={item.createdAt}>{mailDate(item.createdAt)}</time>
                    </span>
                    <span className="mail-subject">{item.reference ? `${item.reference} · ` : ""}{item.title || "Engagement letter"}</span>
                    <span className="mail-preview">{plainText(item.message) || `${money(item.amount)} ${item.feeType}`}</span>
                    <span className="mail-meta">
                      <span className={`pill ${item.status === "Signed" ? "ok" : item.status === "Viewed" ? "w" : ""}`.trim()}>{item.status}</span>
                      <span className="mail-att">Engagement letter</span>
                      <span className="mail-att">{money(item.amount)} {item.feeType}</span>
                      {item.recipientCompany ? <span className="mail-att">{item.recipientCompany}</span> : null}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          ) : <div className="mail-empty">No engagement letters match this view. Use New letter to draft one.</div>}
          {!filtered.length && search ? <div className="mail-empty">Try a different name, matter or reference.</div> : null}
          {visible < filtered.length ? (
            <button className="btn wide mail-more" type="button" onClick={() => setVisible((value) => value + PAGE_SIZE)}>Load more ({filtered.length - visible} remaining)</button>
          ) : null}
        </section>
      </div>
      {detail ? (
        <div className="mail-modal" role="dialog" aria-modal="true" aria-label={detail.title || "Engagement letter"} onClick={(event) => { if (event.target === event.currentTarget) setSelectedId(""); }}>
          <div className="mail-modal-card letter-modal-card">
            <div className="mail-modal-head">
              <div><span className="eyebrow">Engagement letter</span><h3>{detail.reference ? `${detail.reference} · ` : ""}{detail.title || "Legal services"}</h3></div>
              <button className="btn" type="button" onClick={() => setSelectedId("")}>Close</button>
            </div>
            <div className="mail-modal-from">
              <span className="mail-av" style={{ backgroundColor: avatarColor(detail.recipientName) }}>{initials(detail.recipientName)}</span>
              <div><b>{detail.recipientName || detail.clientName || "Client"}</b><small>{detail.recipientEmail || detail.status} · {mailDate(detail.createdAt)}</small></div>
            </div>
            <div className="mail-quote-sum"><small>Engagement amount</small><b>{money(detail.amount)}</b><small>{detail.feeType} · valid {detail.validDays} days</small></div>
            <div className="mail-modal-text" dangerouslySetInnerHTML={{ __html: sanitizeHtml(detail.message) || "No letter text was added." }} />
            {detail.options.length ? <div className="mail-detail-list">{detail.options.map((option, index) => <span className="mail-att" key={`${option}-${index}`}>{option}</span>)}</div> : null}
            <div className="mail-detail-grid">
              <div><small>Reference</small><b>{detail.reference || "—"}</b></div>
              <div><small>Signature</small><b>{detail.signatureRequired ? "Required" : "Not required"}</b></div>
              <div><small>Reminder</small><b>Every {detail.reminderDays} days</b></div>
              <div><small>Signed</small><b>{detail.signedAt ? mailDate(detail.signedAt) : "Awaiting signature"}</b></div>
            </div>
            <div className="letter-actions">
              <button className="btn" type="button" disabled={updatingId === detail.id || detail.status === "Viewed" || detail.status === "Signed"} onClick={() => void updateStatus(detail.id, "Viewed")}>
                {updatingId === detail.id ? "Updating…" : "Mark viewed"}
              </button>
              <button className="btn p" type="button" disabled={updatingId === detail.id || detail.status === "Signed"} onClick={() => void updateStatus(detail.id, "Signed")}>
                {detail.status === "Signed" ? "Signed ✓" : "Mark signed"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {newOpen ? (
        <div className="proposal-modal" role="dialog" aria-modal="true" aria-label="New engagement letter" onClick={(event) => { if (event.target === event.currentTarget) setNewOpen(false); }}>
          <div className="card qp proposal-card letter-composer">
            <div className="proposal-head">
              <div><span className="eyebrow">Engagement letter</span><h3>New letter</h3></div>
              <button className="btn" type="button" onClick={() => setNewOpen(false)}>Close</button>
            </div>
            <label>Letter type</label>
            <div className="letter-type-lock">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10V7a5 5 0 0 1 10 0v3M5 10h14v11H5z" /></svg>
              <b>Engagement letter</b>
              <span>Pre-selected</span>
            </div>
            <label>Recipient</label>
            <div className={`dd quote-recipient ${recipientOpen ? "open" : ""}`.trim()}>
              <button type="button" aria-haspopup="listbox" aria-expanded={recipientOpen} onClick={() => setRecipientOpen((value) => !value)}>
                <span>{selectedRecipient ? selectedRecipient.name : recipientId === MANUAL_RECIPIENT ? "Enter manually" : "Select a recipient"}</span><Chevron />
              </button>
              <ul role="listbox">
                {contacts.map((item) => (
                  <li role="option" aria-selected={recipientId === item.id} key={item.id} onClick={() => { setRecipientId(item.id); setManualName(""); setManualEmail(""); setRecipientOpen(false); }}>
                    <span>{item.name}<small className="mut"> · {item.source}{item.company ? ` · ${item.company}` : ""}</small></span>
                    <svg viewBox="0 0 24 24"><path d="M5 12l5 5L20 7" /></svg>
                  </li>
                ))}
                <li role="option" aria-selected={recipientId === MANUAL_RECIPIENT} onClick={() => { setRecipientId(MANUAL_RECIPIENT); setManualName(""); setManualEmail(""); setRecipientOpen(false); }}>
                  <span>Enter manually</span><svg viewBox="0 0 24 24"><path d="M5 12l5 5L20 7" /></svg>
                </li>
              </ul>
            </div>
            {recipientId === MANUAL_RECIPIENT ? (
              <div className="letter-form-grid">
                <div><label>Client name</label><input value={manualName} onChange={(event) => setManualName(event.target.value)} placeholder="Full name" /></div>
                <div><label>Client email</label><input value={manualEmail} onChange={(event) => setManualEmail(event.target.value)} placeholder="name@example.com" /></div>
              </div>
            ) : null}
            <label>Matter</label>
            <div className={`dd quote-recipient ${matterOpen ? "open" : ""}`.trim()}>
              <button type="button" aria-haspopup="listbox" aria-expanded={matterOpen} onClick={() => setMatterOpen((value) => !value)}>
                <span>{selectedMatter?.title || (matterId === CUSTOM_MATTER ? "Custom matter" : "Select a matter")}</span><Chevron />
              </button>
              <ul role="listbox">
                {matters.map((item) => (
                  <li role="option" aria-selected={matterId === item.id} key={item.id} onClick={() => { setMatterId(item.id); setMatter(item.title); setMatterOpen(false); }}>
                    <span>{item.title}<small className="mut"> · {item.clientName || item.company || "Client"}</small></span>
                    <svg viewBox="0 0 24 24"><path d="M5 12l5 5L20 7" /></svg>
                  </li>
                ))}
                <li role="option" aria-selected={matterId === CUSTOM_MATTER} onClick={() => { setMatterId(CUSTOM_MATTER); setMatter(""); setMatterOpen(false); }}>
                  <span>Custom matter</span><svg viewBox="0 0 24 24"><path d="M5 12l5 5L20 7" /></svg>
                </li>
              </ul>
            </div>
            {(matterId === CUSTOM_MATTER || !matters.length) ? <input value={matter} onChange={(event) => setMatter(event.target.value)} placeholder="Matter or engagement title" aria-label="Matter title" /> : null}
            <div className="letter-form-grid">
              <div>
                <label>Reference</label>
                <input value={reference} onChange={(event) => setReference(event.target.value)} placeholder="ENG-2026-001" />
              </div>
              <div>
                <label>Fee type</label>
                <div className={`dd ${feeOpen ? "open" : ""}`.trim()}>
                  <button type="button" aria-haspopup="listbox" aria-expanded={feeOpen} onClick={() => setFeeOpen((value) => !value)}><span>{FEE_LABELS[fee]}</span><Chevron /></button>
                  <ul role="listbox">
                    {FEE_LABELS.map((label, index) => (
                      <li role="option" aria-selected={fee === index} key={label} onClick={() => { setFee(index); setFeeOpen(false); }}>
                        <span>{label}</span><svg viewBox="0 0 24 24"><path d="M5 12l5 5L20 7" /></svg>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
            <label>Amount</label>
            <div className="amt"><span>$</span><input value={amount} onChange={(event) => setAmount(event.target.value.replace(/[^0-9]/g, ""))} inputMode="numeric" aria-label="Amount" /></div>
            <div className="qa">{[950, 1800, 2500].map((value) => <button className={`chip ${amount === String(value) ? "on" : ""}`.trim()} type="button" key={value} onClick={() => setAmount(String(value))}>{money(value)}</button>)}</div>
            <label>Letter</label>
            <RichTextEditor value={message} onChange={setMessage} placeholder="Paste or write the full engagement letter…" ariaLabel="Engagement letter message" />
            <label>Options</label>
            <div className="opt">
              <div className="row"><div className="g"><p>One revision round included</p></div><Switch on={options[0]} ariaLabel="One revision round included" onClick={() => setOptions((prev) => [!prev[0], prev[1], prev[2]])} /></div>
              <div className="row"><div className="g"><p>Free 15 min consultation</p></div><Switch on={options[1]} ariaLabel="Free 15 min consultation" onClick={() => setOptions((prev) => [prev[0], !prev[1], prev[2]])} /></div>
              <div className="row"><div className="g"><p>Client portal access included</p></div><Switch on={options[2]} ariaLabel="Client portal access included" onClick={() => setOptions((prev) => [prev[0], prev[1], !prev[2]])} /></div>
              <div className="row"><div className="g"><p>Signature required</p></div><Switch on={signatureRequired} ariaLabel="Signature required" onClick={() => setSignatureRequired((value) => !value)} /></div>
            </div>
            <label>Signature reminder</label>
            <div className={`dd ${reminderOpen ? "open" : ""}`.trim()}>
              <button type="button" aria-haspopup="listbox" aria-expanded={reminderOpen} onClick={() => setReminderOpen((value) => !value)}><span>Every {reminderDays} days</span><Chevron /></button>
              <ul role="listbox">
                {[3, 5, 7, 14].map((value) => (
                  <li role="option" aria-selected={reminderDays === value} key={value} onClick={() => { setReminderDays(value); setReminderOpen(false); }}>
                    <span>Every {value} days</span><svg viewBox="0 0 24 24"><path d="M5 12l5 5L20 7" /></svg>
                  </li>
                ))}
              </ul>
            </div>
            <div className="sum">
              <small>The client will see</small>
              <b>{activeMatter || "Engagement letter"}{reference ? ` · ${reference}` : ""}</b>
              <small>{summary} · {signatureRequired ? "signature required" : "no signature required"}</small>
              <div className="sum-message" dangerouslySetInnerHTML={{ __html: sanitizeHtml(message) || "No letter text added." }} />
              <small>Valid for 7 days</small>
            </div>
            <button className="btn p wide" type="button" disabled={!recipientName || !activeMatter || !Number(amount.replace(/\D/g, "") || 0) || sending} onClick={() => void sendLetter()}>
              {sending ? "Sending…" : "Send engagement letter →"}
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}

function Chevron() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>;
}
