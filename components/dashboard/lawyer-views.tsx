"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CustomSelect } from "@/components/common/custom-select";
import { fetchJson, postJson } from "./client";
import { Icon, Pill, Switch } from "./ui";
import { InboxMailList } from "./inbox-mail-list";
import { RichTextEditor } from "./rich-text-editor";
import { sanitizeHtml } from "./sanitize";
import { readArray, type JsonRecord } from "./types";

type Inquiry = {
  id: string;
  clientName: string;
  email: string;
  company: string;
  title: string;
  practiceArea: string;
  budget: string;
  urgency: string;
  description: string;
  status: string;
  createdAt: string;
};

type Quote = {
  id: string;
  inquiryId: string;
  recipientName: string;
  recipientCompany: string;
  clientName: string;
  title: string;
  feeType: string;
  amount: number;
  options: string[];
  proposalType: string;
  status: string;
  createdAt: string;
};

type DiaryItem = {
  id: string;
  date: string;
  title: string;
  details: string;
  matter: string;
  type: string;
  status: string;
  dueAt: string;
  clientId: string;
  clientName: string;
  clientEmail: string;
  visibleToClient: boolean;
  start?: string;
  location?: string;
};

type ContactOption = { id: string; key?: string; name: string; company: string; email: string; source: string };

type DashboardData = {
  stats: { newInquiries: number; activeCases: number; hearingsThisWeek: number; earnedThisMonth: number };
  inquiries: Inquiry[];
  schedule: DiaryItem[];
  availability: Record<string, { enabled?: boolean; start?: string; end?: string }>;
  acceptingNewClients: boolean;
};

type EarningsData = {
  payments: Array<{ id: string; clientName: string; matter: string; amount: number; status: string; paidAt: string }>;
  stats: { thisMonth: number; outstanding: number; paidOut: number; avgPerCase: number };
  chart: Array<{ label: string; total: number; height: number }>;
};

const FEE_LABELS = ["Fixed fee", "Hourly", "Retainer"];
const FEE_VALUES = ["fixed fee", "per hour", "monthly retainer"];
const STATUSES = ["All", "New", "Quoted", "Accepted", "Sent"];
const FILTER_TYPES = ["All types", "New", "Quoted", "Accepted", "Sent", "Viewed", "Signed", "Inquiry", "Quote", "Proposal", "Engagement letter", "Query", "Documents"];
const PROPOSAL_TYPES = ["proposal", "engagement letter", "query"] as const;
const PROPOSAL_LABELS: Record<string, string> = {
  proposal: "Proposal",
  "engagement letter": "Engagement letter",
  query: "Query",
};
const DIARY_TYPES = [
  "Case note", "Call summary", "Client update", "Filing deadline", "Hearing",
  "Court order", "Discovery request", "Document review", "Evidence note",
  "Legal research", "Meeting summary", "Motion deadline", "Payment reminder",
  "Statute deadline", "Strategy note", "Subpoena deadline", "Witness note", "Follow-up",
] as const;
const DIARY_DEFAULTS: Record<string, number> = {
  "Filing deadline": 14,
  "Motion deadline": 7,
  "Statute deadline": 30,
  "Subpoena deadline": 10,
  "Payment reminder": 7,
  "Discovery request": 14,
  "Court order": 3,
};
const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function text(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function money(value: unknown): string {
  const amount = typeof value === "number" ? value : Number(value) || 0;
  return `$${Math.round(amount).toLocaleString("en-US")}`;
}

function dateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function mondayOf(date: Date): Date {
  const result = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const offset = (result.getDay() + 6) % 7;
  result.setDate(result.getDate() - offset);
  return result;
}

function shortDate(value: unknown): string {
  if (!value) return "—";
  const date = new Date(text(value));
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function timeOf(value: unknown): string {
  if (!value) return "";
  const date = new Date(text(value));
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });
}

function asInquiry(value: JsonRecord): Inquiry {
  return {
    id: text(value.id),
    clientName: text(value.clientName),
    email: text(value.email),
    company: text(value.company),
    title: text(value.title),
    practiceArea: text(value.practiceArea),
    budget: text(value.budget),
    urgency: text(value.urgency, "Standard"),
    description: text(value.description),
    status: text(value.status, "New"),
    createdAt: text(value.createdAt),
  };
}

function asDiary(value: JsonRecord): DiaryItem {
  return {
    id: text(value.id),
    date: text(value.date),
    title: text(value.title),
    details: text(value.details),
    matter: text(value.matter),
    type: text(value.type, "note"),
    status: text(value.status, "Logged"),
    dueAt: text(value.dueAt),
    clientId: text(value.clientId),
    clientName: text(value.clientName),
    clientEmail: text(value.clientEmail),
    visibleToClient: value.visibleToClient === true,
    start: text(value.start),
    location: text(value.location),
  };
}

function Chevron() {
  return <svg className="ch" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6" /></svg>;
}

export function DashboardHomeView({ firstName, navigate }: { firstName: string; navigate: (key: string) => void }) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [profile, setProfile] = useState<JsonRecord>({});
  const [accepting, setAccepting] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [dashboard, profileData] = await Promise.all([
          fetchJson<JsonRecord>("/api/lawyer/dashboard"),
          fetchJson<JsonRecord>("/api/account/profile"),
        ]);
        if (!active) return;
        setData({
          stats: {
            newInquiries: Number((dashboard.stats as JsonRecord)?.newInquiries) || 0,
            activeCases: Number((dashboard.stats as JsonRecord)?.activeCases) || 0,
            hearingsThisWeek: Number((dashboard.stats as JsonRecord)?.hearingsThisWeek) || 0,
            earnedThisMonth: Number((dashboard.stats as JsonRecord)?.earnedThisMonth) || 0,
          },
          inquiries: readArray<JsonRecord>(dashboard.inquiries).map(asInquiry),
          schedule: readArray<JsonRecord>(dashboard.schedule).map(asDiary),
          availability: (dashboard.availability as DashboardData["availability"]) || {},
          acceptingNewClients: dashboard.acceptingNewClients !== false,
        });
        setAccepting(dashboard.acceptingNewClients !== false);
        setProfile((profileData.profile && typeof profileData.profile === "object" ? profileData.profile : {}) as JsonRecord);
        setError("");
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : "Unable to load dashboard");
      }
    })();
    return () => { active = false; };
  }, []);

  const toggleAccepting = async () => {
    const next = !accepting;
    setAccepting(next);
    try {
      await postJson("/api/account/profile", {
        name: text(profile.name),
        profile: {
          practiceAreas: text(profile.practiceAreas),
          hourlyRate: text(profile.hourlyRate),
          about: text(profile.about),
          availability: profile.availability && typeof profile.availability === "object" ? profile.availability : {},
          acceptingNewClients: next,
        },
      });
    } catch (e) {
      setAccepting(accepting);
      setError(e instanceof Error ? e.message : "Unable to update availability");
    }
  };

  if (!data) return <div className="card empty"><p>{error || "Loading…"}</p></div>;
  return <><DashboardView data={data} firstName={firstName} accepting={accepting} onAccepting={() => void toggleAccepting()} navigate={navigate} />{error ? <div className="card empty"><p>{error}</p></div> : null}</>;
}

export function DashboardView({ data, firstName, accepting, onAccepting, navigate }: {
  data: DashboardData;
  firstName: string;
  accepting: boolean;
  onAccepting: () => void;
  navigate: (key: string) => void;
}) {
  const waitingQuotes = data.stats.newInquiries;
  return (
    <>
      <div className="top">
        <div><h1>Good morning, {firstName}</h1><p className="sub">Your practice at a glance.</p></div>
        <button className="btn p" type="button" onClick={() => navigate("inquiries")}>Review inquiries</button>
      </div>
      <div className="grid g4">
        <div className="card stat"><span>New inquiries</span><b>{data.stats.newInquiries}</b></div>
        <div className="card stat"><span>Active cases</span><b>{data.stats.activeCases}</b></div>
        <div className="card stat"><span>Hearings this week</span><b>{data.stats.hearingsThisWeek}</b></div>
        <div className="card stat"><span>Earned this month</span><b>{money(data.stats.earnedThisMonth)}</b></div>
      </div>
      <div className="grid g2" style={{ marginTop: 16 }}>
        <div className="card">
          <h3>Today&apos;s schedule <button className="link-btn" type="button" onClick={() => navigate("diary")}>Open diary</button></h3>
          {data.schedule.length ? data.schedule.map((item, index) => {
            const time = timeOf(item.start);
            const court = /hearing|court|filing|motion|statute|subpoena/i.test(`${item.title} ${item.type} ${item.location || ""}`);
            const label = text(item.type, "") && text(item.type, "") !== "note" ? text(item.type, "") : court ? "Court" : "Video";
            const detail = item.matter || item.details || item.clientName || item.location || "Appointment";
            return <div className="row" key={`${item.id || item.start || item.title}-${index}`}><div className="g"><p>{time ? `${time} · ` : ""}{item.title}</p><small>{detail}</small></div><span className={`pill ${court ? "w" : ""}`.trim()}>{label}</span></div>;
          }) : <div className="empty"><p>Your calendar is clear today.</p></div>}
        </div>
        <div className="card">
          <h3>Waiting on you</h3>
          <div className="row"><div className="g"><p>{waitingQuotes} {waitingQuotes === 1 ? "inquiry" : "inquiries"} to review</p><small>Open inquiries to respond</small></div><button className="btn" type="button" onClick={() => navigate("inquiries")}>Open</button></div>
          <div className="row"><div className="g"><p>Availability</p><small>{accepting ? "Accepting new clients" : "Not accepting new clients"}</small></div><Switch on={accepting} ariaLabel="Accepting new clients" onClick={onAccepting} /></div>
        </div>
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <InboxMailList role="lawyer" direction="in" compact title="Received messages" />
      </div>
    </>
  );
}

export function InquiriesView() {
  const [inquiries, setInquiries] = useState<Inquiry[]>([]);
  const [contacts, setContacts] = useState<ContactOption[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [filter, setFilter] = useState("All");
  const [typeFilter, setTypeFilter] = useState("All types");
  const [heldFilter, setHeldFilter] = useState("");
  const [draftOpen, setDraftOpen] = useState(false);
  const [recipientId, setRecipientId] = useState("");
  const [recipientOpen, setRecipientOpen] = useState(false);
  const [feeOpen, setFeeOpen] = useState(false);
  const [typeOpen, setTypeOpen] = useState(false);
  const [fee, setFee] = useState(0);
  const [amount, setAmount] = useState("1800");
  const [message, setMessage] = useState("");
  const [proposalType, setProposalType] = useState<(typeof PROPOSAL_TYPES)[number]>("proposal");
  const [options, setOptions] = useState<boolean[]>([true, false]);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const holdTimer = useRef<number | null>(null);

  const load = async () => {
    try {
      const [inqData, peerData] = await Promise.all([
        fetchJson<JsonRecord>("/api/lawyer/inquiries"),
        fetchJson<JsonRecord>("/api/chat/peers"),
      ]);
      const loaded = readArray<JsonRecord>(inqData.inquiries).map(asInquiry);
      setInquiries(loaded);
      const peers = readArray<JsonRecord>(peerData.peers).map((peer) => ({
        id: text(peer.id),
        name: text(peer.name, text(peer.email, "Contact")),
        company: text(peer.firmName),
        email: text(peer.email),
        source: "Chat",
      }));
      const fromInquiries = loaded.map((item) => ({
        id: item.email || item.id,
        name: item.clientName,
        company: item.company,
        email: item.email,
        source: item.company || "Inquiry",
      }));
      const merged = new Map<string, ContactOption>();
      [...peers, ...fromInquiries].forEach((item) => { if (item.id) merged.set(item.id, item); });
      setContacts([...merged.values()]);
      setSelectedId((current) => (loaded.some((item) => item.id === current) ? current : loaded[0]?.id || ""));
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load inquiries");
    }
  };

  useEffect(() => { void Promise.resolve().then(() => load()); }, []);
  useEffect(() => () => { if (holdTimer.current) window.clearTimeout(holdTimer.current); }, []);

  const selected = inquiries.find((item) => item.id === selectedId) || inquiries[0] || null;
  const selectedRecipient = contacts.find((item) => item.id === recipientId);
  const counts = {
    New: inquiries.filter((item) => item.status === "New").length,
    Quoted: inquiries.filter((item) => item.status === "Quoted").length,
    Accepted: inquiries.filter((item) => item.status === "Accepted").length,
  };
  const summary = `${money(amount.replace(/\D/g, "") || 0)} ${FEE_VALUES[fee]}`;
  const listProps = {
    role: "lawyer" as const,
    status: filter,
    type: typeFilter,
    hideWhenEmpty: filter !== "All" || typeFilter !== "All types",
  };

  const startHold = (item: string) => {
    if (holdTimer.current) window.clearTimeout(holdTimer.current);
    holdTimer.current = window.setTimeout(() => setHeldFilter(item), 3000);
  };
  const stopHold = () => {
    if (holdTimer.current) { window.clearTimeout(holdTimer.current); holdTimer.current = null; }
  };

  const sendProposal = async () => {
    if (!selected || !selectedRecipient) return;
    setSending(true);
    try {
      await postJson("/api/lawyer/quotes", {
        inquiryId: selected.id,
        recipientId: selectedRecipient.id,
        recipientName: selectedRecipient.name,
        recipientCompany: selectedRecipient.company,
        feeType: FEE_VALUES[fee],
        amount: Number(amount.replace(/\D/g, "") || 0),
        message: message.trim(),
        proposalType,
        options: [
          options[0] ? "One revision round included" : "",
          options[1] ? "Free 15 min consultation" : "",
        ].filter(Boolean),
      });
      setMessage("");
      setDraftOpen(false);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to send proposal");
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <div className="hero iq-hero">
        <div className="iq-hero-top">
          <span className="eyebrow">Inbox · prospective clients</span>
          <button className="btn p draft-btn" type="button" onClick={() => setDraftOpen(true)}>
            <svg className="draft-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z" />
            </svg>
            <span>Draft mail</span>
          </button>
        </div>
        <h1 style={{ marginTop: 12 }}>Inquiries &amp; quotes</h1>
        <p className="sub" style={{ maxWidth: 520 }}>Respond quickly, quote clearly, and turn conversations into engagements.</p>
        <div className="mstats">
          <div><small>New</small><b>{counts.New}</b></div>
          <div><small>Quoted</small><b>{counts.Quoted}</b></div>
          <div><small>Accepted</small><b>{counts.Accepted}</b></div>
          <div><small>Total</small><b>{inquiries.length}</b></div>
        </div>
      </div>
      {error ? <div className="card empty"><p>{error}</p></div> : null}
      <div className="chips iq-chips">
        {STATUSES.map((item) => (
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
        <select className="company-filter" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} aria-label="Filter by kind">
          {FILTER_TYPES.map((item) => <option value={item} key={item}>{item}</option>)}
        </select>
      </div>
      {filter !== "All" || typeFilter !== "All types" ? (
        <div className="card">
          <InboxMailList {...listProps} title={`Results · ${filter === "All" ? typeFilter : filter}`} hideWhenEmpty={false} onSelect={(item) => setSelectedId(text(item.meta?.recordId))} />
        </div>
      ) : (
        <>
          <div className="iq-stack">
            <div className="card">
              <InboxMailList {...listProps} title="Mail" kinds={["inquiry", "email"]} direction="in" onSelect={(item) => setSelectedId(text(item.meta?.recordId))} />
            </div>
            <div className="card">
              <InboxMailList {...listProps} title="Documents" kinds={["documents"]} direction="in" />
            </div>
            <div className="card">
              <InboxMailList {...listProps} title="Received quotes" kinds={["quote"]} direction="in" />
            </div>
            <div className="card">
              <InboxMailList {...listProps} title="Proposals" kinds={["quote"]} direction="out" />
            </div>
          </div>
          <div className="card" style={{ marginTop: 16 }}>
            <InboxMailList {...listProps} title="Recent sent proposal" kinds={["quote"]} direction="out" />
          </div>
        </>
      )}
      {draftOpen ? (
        <div className="proposal-modal" role="dialog" aria-modal="true" aria-label="Proposal to" onClick={(event) => { if (event.target === event.currentTarget) setDraftOpen(false); }}>
          <div className="card qp proposal-card">
            <div className="proposal-head">
              <div><span className="eyebrow">Draft proposal</span><h3>Proposal to</h3></div>
              <button className="btn" type="button" onClick={() => setDraftOpen(false)}>Close</button>
            </div>
            <label>Type</label>
            <div className={`dd ${typeOpen ? "open" : ""}`.trim()}>
              <button type="button" aria-haspopup="listbox" aria-expanded={typeOpen} onClick={() => setTypeOpen((value) => !value)}><span>{PROPOSAL_LABELS[proposalType]}</span><Chevron /></button>
              <ul role="listbox">
                {PROPOSAL_TYPES.map((item) => (
                  <li role="option" aria-selected={proposalType === item} key={item} onClick={() => { setProposalType(item); setTypeOpen(false); }}>
                    <span>{PROPOSAL_LABELS[item]}</span><svg viewBox="0 0 24 24"><path d="M5 12l5 5L20 7" /></svg>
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
                    <svg viewBox="0 0 24 24"><path d="M5 12l5 5L20 7" /></svg>
                  </li>
                )) : <li className="mut">No contacts yet</li>}
              </ul>
            </div>
            <h3 style={{ fontSize: 22, margin: "14px 0 2px", display: "block" }}>{selected?.clientName || "No inquiry selected"}</h3>
            <p className="mut" style={{ marginBottom: 18 }}>{selected ? `${selected.title}${selected.budget ? ` · budget ${selected.budget}` : ""}` : "Inquiries will appear here when received."}</p>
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
            <label>Amount</label>
            <div className="amt"><span>$</span><input value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9]/g, ""))} inputMode="numeric" aria-label="Amount" /></div>
            <div className="qa">{[950, 1800, 2500].map((value) => <button className={`chip ${amount === String(value) ? "on" : ""}`.trim()} type="button" key={value} onClick={() => setAmount(String(value))}>{money(value)}</button>)}</div>
            <label>Message</label>
            <RichTextEditor value={message} onChange={setMessage} placeholder="Write the full message for the client…" ariaLabel="Proposal message" />
            <label>Options</label>
            <div className="opt">
              <div className="row"><div className="g"><p>One revision round included</p></div><Switch on={options[0]} ariaLabel="One revision round included" onClick={() => setOptions((prev) => [!prev[0], prev[1]])} /></div>
              <div className="row"><div className="g"><p>Free 15 min consultation</p></div><Switch on={options[1]} ariaLabel="Free 15 min consultation" onClick={() => setOptions((prev) => [prev[0], !prev[1]])} /></div>
            </div>
            <div className="sum">
              <small>The client will see</small>
              <b>{summary}</b>
              <div className="sum-message" dangerouslySetInnerHTML={{ __html: sanitizeHtml(message) || "No message added." }} />
              <small>Valid for 7 days</small>
            </div>
            <button className="btn p wide" type="button" disabled={!selected || !selectedRecipient || sending} onClick={() => void sendProposal()}>{sending ? "Sending…" : selected?.status === "Accepted" ? "Accepted ✓" : selected?.status === "Quoted" ? "Resend proposal" : "Send proposal →"}</button>
          </div>
        </div>
      ) : null}
    </>
  );
}

export function DiaryView() {
  const [items, setItems] = useState<DiaryItem[]>([]);
  const [clients, setClients] = useState<ContactOption[]>([]);
  const [weekOffset, setWeekOffset] = useState(0);
  const [dayIndex, setDayIndex] = useState((new Date().getDay() + 6) % 7);
  const [matter, setMatter] = useState("");
  const [type, setType] = useState<string>("Case note");
  const [dueAt, setDueAt] = useState("");
  const [clientId, setClientId] = useState("");
  const [clientName, setClientName] = useState("");
  const [clientEmail, setClientEmail] = useState("");
  const [visibleToClient, setVisibleToClient] = useState(false);
  const [details, setDetails] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const week = useMemo(() => {
    const start = mondayOf(new Date());
    start.setDate(start.getDate() + weekOffset * 7);
    return DAY_NAMES.map((label, index) => {
      const date = new Date(start);
      date.setDate(start.getDate() + index);
      return { label, key: dateKey(date), day: date.getDate(), month: date.toLocaleDateString("en-US", { month: "long" }) };
    });
  }, [weekOffset]);

  const load = async () => {
    try {
      const [diaryData, peerData, inquiryData] = await Promise.all([
        fetchJson<JsonRecord>("/api/lawyer/diary"),
        fetchJson<JsonRecord>("/api/chat/peers"),
        fetchJson<JsonRecord>("/api/lawyer/inquiries"),
      ]);
      const entries = readArray<JsonRecord>(diaryData.entries).map(asDiary);
      const appointments = readArray<JsonRecord>(diaryData.appointments).map(asDiary).map((item) => ({ ...item, date: text(item.start).slice(0, 10) }));
      setItems([...entries, ...appointments]);

      const contactKey = (value: string) => text(value).trim().toLowerCase();
      const peers = readArray<JsonRecord>(peerData.peers).map((peer) => {
        const id = text(peer.id);
        const email = text(peer.email);
        return {
          id,
          key: contactKey(email) || `peer:${id}`,
          name: text(peer.name, text(email, "Contact")),
          company: text(peer.firmName),
          email,
          source: "Chat",
        };
      });
      const inquiries = readArray<JsonRecord>(inquiryData.inquiries).map((item) => {
        const id = text(item.email, text(item.id));
        const email = text(item.email);
        return {
          id,
          key: contactKey(email) || `inquiry:${id}`,
          name: text(item.clientName, "Client"),
          company: text(item.company),
          email,
          source: "Inquiry",
        };
      });
      const merged = new Map<string, ContactOption>();
      [...peers, ...inquiries].forEach((item) => {
        const key = item.key || item.id;
        if (key && !merged.has(key)) merged.set(key, item);
      });
      setClients([...merged.values()]);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load diary");
    }
  };

  useEffect(() => { void Promise.resolve().then(() => load()); }, []);

  const selectedKey = week[dayIndex]?.key || "";
  const dayItems = items.filter((item) => item.date === selectedKey);
  const clientOptions = useMemo(() => {
    const base = (item: ContactOption) => `${item.name}${item.company ? ` · ${item.company}` : ""}`;
    const counts: Record<string, number> = {};
    clients.forEach((item) => {
      const label = base(item).toLowerCase();
      counts[label] = (counts[label] || 0) + 1;
    });
    const seen: Record<string, number> = {};
    return clients.map((item) => {
      const label = base(item);
      const duplicate = (counts[label.toLowerCase()] || 0) > 1;
      const candidate = duplicate ? `${label} (${item.email || item.key || item.id})` : label;
      const occurrence = seen[candidate] || 0;
      seen[candidate] = occurrence + 1;
      return { key: item.key || item.id, label: occurrence ? `${candidate} (${occurrence + 1})` : candidate };
    });
  }, [clients]);
  const clientLabels = ["No client", ...clientOptions.map((item) => item.label)];
  const selectedClient = clients.find((item) => (item.key || item.id) === clientId);
  const activeClientLabel = selectedClient ? clientOptions.find((item) => item.key === (selectedClient.key || selectedClient.id))?.label || "No client" : "No client";
  const deadline = useMemo(() => {
    const now = new Date().getTime();
    const candidates = items
      .filter((item) => /deadline/i.test(`${item.type} ${item.status}`))
      .map((item) => ({ item, time: new Date(item.dueAt || `${item.date}T23:59:00`).getTime() }))
      .filter((entry) => Number.isFinite(entry.time) && entry.time >= now)
      .sort((a, b) => a.time - b.time);
    return candidates[0] || null;
  }, [items]);
  const deadlineDays = deadline ? Math.max(0, Math.ceil((deadline.time - new Date().getTime()) / 86400000)) : 0;
  const deadlineProgress = deadline ? Math.max(6, Math.min(100, Math.round((1 / Math.max(1, deadlineDays + 1)) * 100))) : 0;

  const save = async () => {
    if (!details.trim()) return;
    setSaving(true);
    try {
      await postJson("/api/lawyer/diary", {
        date: selectedKey,
        title: details.trim().length > 70 ? `${details.trim().slice(0, 67)}…` : details.trim(),
        details: details.trim(),
        matter,
        type,
        dueAt: dueAt || null,
        clientId,
        clientName,
        clientEmail,
        visibleToClient: visibleToClient && Boolean(clientId),
      });
      setDetails("");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save diary entry");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="hero">
        <span className="eyebrow">Week of {week[0]?.month || "—"} {week[0]?.day || "—"}</span>
        <h1 style={{ marginTop: 12 }}>Case diary</h1>
        <p className="sub" style={{ maxWidth: 560 }}>Hearings, deadlines and notes across your matters, in one timeline.</p>
        <div className="mstats">
          <div><small>Hearings</small><b>{items.filter((item) => item.type === "hearing").length}</b></div>
          <div><small>Deadlines</small><b>{items.filter((item) => /deadline/i.test(item.type)).length}</b></div>
          <div><small>Calls &amp; meetings</small><b>{items.filter((item) => /call|meeting/i.test(item.type)).length}</b></div>
          <div><small>Notes logged</small><b>{items.filter((item) => !/deadline|hearing/i.test(item.type)).length}</b></div>
        </div>
      </div>
      {error ? <div className="card empty"><p>{error}</p></div> : null}
      <div className="wk-wrap">
        <button className="wk-nav prev" type="button" aria-label="Previous week" onClick={() => setWeekOffset((value) => value - 1)}>‹</button>
        <div className="wk">
          {week.map((day, index) => (
            <button className={index === dayIndex ? "on" : ""} type="button" key={day.key} onClick={() => setDayIndex(index)}>
              {day.label}<b>{day.day}</b><span className="dots">{items.filter((item) => item.date === day.key).slice(0, 3).map((item, index) => <i key={`${item.id || item.title}-${index}`} />)}</span>
            </button>
          ))}
        </div>
        <button className="wk-nav next" type="button" aria-label="Next week" onClick={() => setWeekOffset((value) => value + 1)}>›</button>
      </div>
      <div className="grid g2">
        <div className="card">
          <h3>{DAY_NAMES[dayIndex]} {week[dayIndex]?.day} <span className="mut" style={{ fontWeight: 400, fontSize: 13 }}>{dayItems.length} {dayItems.length === 1 ? "item" : "items"}</span></h3>
          {dayItems.length ? dayItems.map((item, index) => (
            <div className="ev" key={`${item.id || item.title}-${index}`}>
              <span className="evi"><Icon path={/hearing/i.test(item.type) ? '<path d="M12 3v18M5 21h14M3 8h18M6 8V5h12v3"/>' : /deadline/i.test(item.type) ? '<path d="M5 3h14v18l-7-4-7 4z"/>' : /call/i.test(item.type) ? '<path d="M5 4h4l2 5-3 2a13 13 0 005 5l2-3 5 2v4a2 2 0 01-2 2A17 17 0 013 6a2 2 0 012-2z"/>' : '<path d="M5 3h12a2 2 0 012 2v16H7a2 2 0 01-2-2zM9 8h6M9 12h6"/>'} /></span>
              <div className="bx">
                <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "flex-start" }}>
                  <div><p style={{ fontWeight: 700 }}>{item.title}</p><small className="mut">{item.start ? timeOf(item.start) : "All day"} · {item.type} · {item.matter || item.details || item.location || "Diary entry"}</small></div>
                  <span className="ev-pills"><Pill tone={item.status === "Done" ? "ok" : /due soon/i.test(item.status) ? "w" : ""}>{item.status}</Pill>{item.visibleToClient ? <Pill tone="ok">Client visible</Pill> : null}</span>
                </div>
              </div>
            </div>
          )) : <div className="empty"><p style={{ font: "22px var(--f2)", color: "var(--tx)" }}>A clear day</p><p>Nothing scheduled. Log a note or a deadline on the right.</p></div>}
        </div>
        <div style={{ display: "grid", gap: 16, alignContent: "start" }}>
          <div className="card">
            <h3>Next deadline</h3>
            <p className="dl">{deadline ? `${deadlineDays} ${deadlineDays === 1 ? "day" : "days"}` : "—"}</p>
            <p style={{ fontWeight: 700, marginTop: 4 }}>{deadline?.item.title || "No upcoming deadline"}</p>
            <small className="mut">{deadline ? `${deadline.item.matter || "Matter"} · ${shortDate(deadline.item.dueAt || deadline.item.date)}` : "Deadlines will appear here when scheduled"}</small>
            <div className="bar"><i style={{ width: `${deadlineProgress}%` }} /></div>
          </div>
          <div className="card">
            <h3>Add to diary</h3>
            <div className="f">
              <label>Matter</label>
              <input value={matter} onChange={(e) => setMatter(e.target.value)} placeholder="Enter the matter name" aria-label="Matter" />
              <CustomSelect
                id="diary-type"
                className="diary-select"
                label="Type"
                options={[...DIARY_TYPES]}
                value={type}
                onChange={(value) => {
                  setType(value);
                  const days = DIARY_DEFAULTS[value] || 0;
                  if (!days) { setDueAt(""); return; }
                  const date = new Date();
                  date.setDate(date.getDate() + days);
                  setDueAt(dateKey(date));
                }}
              />
              {DIARY_DEFAULTS[type] ? <><label>Deadline</label><input type="date" value={dueAt} onChange={(e) => setDueAt(e.target.value)} aria-label="Deadline" /></> : null}
              <CustomSelect
                id="diary-client"
                className="diary-select"
                label="Client"
                options={clientLabels}
                value={activeClientLabel}
                onChange={(value) => {
                  const option = clientOptions.find((item) => item.label === value);
                  const match = clients.find((item) => (item.key || item.id) === option?.key);
                  setClientId(match?.id || "");
                  setClientName(match?.name || "");
                  setClientEmail(match?.email || "");
                  if (!match) setVisibleToClient(false);
                }}
              />
              <div className="tg" style={{ marginTop: 2 }}><Switch on={visibleToClient} ariaLabel="Share note with client" onClick={() => setVisibleToClient((value) => !value)} /><span>Share with client</span></div>
              <label>Details</label>
              <textarea rows={4} value={details} onChange={(e) => setDetails(e.target.value)} placeholder="Log a call, filing or observation…" />
              <button className="btn p wide" type="button" disabled={saving || !details.trim() || (visibleToClient && !clientId)} onClick={() => void save()}>{saving ? "Saving…" : `Save to ${DAY_NAMES[dayIndex]} ${week[dayIndex]?.day}`}</button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

export function EarningsView() {
  const [data, setData] = useState<EarningsData | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const result = await fetchJson<JsonRecord>("/api/lawyer/earnings");
        if (!active) return;
        setData({
          payments: readArray<JsonRecord>(result.payments).map((item) => ({
            id: text(item.id),
            clientName: text(item.clientName),
            matter: text(item.matter),
            amount: typeof item.amount === "number" ? item.amount : Number(item.amount) || 0,
            status: text(item.status, "Paid"),
            paidAt: text(item.paidAt),
          })),
          stats: {
            thisMonth: Number((result.stats as JsonRecord)?.thisMonth) || 0,
            outstanding: Number((result.stats as JsonRecord)?.outstanding) || 0,
            paidOut: Number((result.stats as JsonRecord)?.paidOut) || 0,
            avgPerCase: Number((result.stats as JsonRecord)?.avgPerCase) || 0,
          },
          chart: readArray<JsonRecord>(result.chart).map((item) => ({
            label: text(item.label),
            total: Number(item.total) || 0,
            height: Number(item.height) || 4,
          })),
        });
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : "Unable to load earnings");
      }
    })();
    return () => { active = false; };
  }, []);

  const exportCsv = () => {
    const rows = [["Client", "Matter", "Amount", "Status", "Date"], ...(data?.payments || []).map((item) => [item.clientName, item.matter, String(item.amount), item.status, shortDate(item.paidAt)])];
    const csv = rows.map((row) => row.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "earnings.csv";
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <div className="top">
        <div><h1>Earnings</h1><p className="sub">Fees billed and collected.</p></div>
        <button className="btn" type="button" onClick={exportCsv}>Export CSV</button>
      </div>
      {error ? <div className="card empty"><p>{error}</p></div> : null}
      <div className="grid g4">
        <div className="card stat"><span>This month</span><b>{money(data?.stats.thisMonth || 0)}</b></div>
        <div className="card stat"><span>Outstanding</span><b>{money(data?.stats.outstanding || 0)}</b></div>
        <div className="card stat"><span>Paid out</span><b>{money(data?.stats.paidOut || 0)}</b></div>
        <div className="card stat"><span>Avg. per case</span><b>{money(data?.stats.avgPerCase || 0)}</b></div>
      </div>
      <div className="grid g2" style={{ marginTop: 16 }}>
        <div className="card">
          <h3>Last six months</h3>
          <div className="chart">{data?.chart.map((item, index) => <div key={`${item.label}-${index}`}><i style={{ height: `${item.height}%` }} />{item.label}<small>{money(item.total)}</small></div>)}</div>
        </div>
        <div className="card">
          <h3>Recent payments</h3>
          {data?.payments.length ? data.payments.slice(0, 8).map((item, index) => (
            <div className="row" key={`${item.id}-${index}`}><div className="g"><p>{item.clientName}</p><small>{item.matter || shortDate(item.paidAt)}</small></div><b>{money(item.amount)}</b><Pill tone={item.status === "Paid" ? "ok" : "w"}>{item.status}</Pill></div>
          )) : <div className="empty"><p>No payments recorded yet.</p></div>}
        </div>
      </div>
    </>
  );
}

