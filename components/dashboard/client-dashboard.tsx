"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { useDashboardIdentity, useSidebar } from "./identity";
import { DashboardShell, type NavItem } from "./shell";
import { ChatPanel } from "./chat";
import { CasesDocumentsView } from "./case-documents";
import { ClientInquiriesView } from "./client-inquiries";
import { LegalAiWorkspace } from "./legal-ai-workspace";
import { fetchJson, postJson } from "./client";
import { EmptyState, SectionHead } from "./ui";
import { initials } from "./types";

const I = {
  d: '<path d="M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z"/>',
  a: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>',
  l: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-5-5"/>',
  p: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  c: '<path d="M4 4h10l6 6v10H4z"/><path d="M14 4v6h6"/>',
  m: '<path d="M4 5h16v11H9l-5 4z"/>',
  $: '<rect x="3" y="6" width="18" height="12" rx="3"/><path d="M3 10h18"/>',
  q: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 10h8M8 13h5"/>',
};

const NAV: NavItem[] = [
  { key: "dashboard", label: "Dashboard", icon: I.d },
  { key: "chat", label: "AI chat", icon: I.a },
  { key: "legal-ai", label: "Legal AI suite", icon: I.c },
  { key: "lawyers", label: "Find a lawyer", icon: I.l },
  { key: "appointments", label: "Appointments", icon: I.p },
  { key: "cases", label: "Cases & documents", icon: I.c },
  { key: "inquiries", label: "Inquiries & quotes", icon: I.q },
  { key: "messages", label: "Messages", icon: I.m },
  { key: "payments", label: "Payments & reviews", icon: I.$ },
];

const NAV_KEYS = new Set(NAV.map((item) => item.key));
const WEEKDAYS = ["M", "T", "W", "T", "F", "S", "S"];

type DashboardStats = {
  activeCases?: string | number;
  nextAppointment?: string;
  unreadMessages?: string | number;
  balanceDue?: string | number;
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
  updatedAt?: string;
  createdAt?: string;
  caseNumber?: string;
  number?: string;
  reference?: string;
};

type AppointmentItem = {
  id?: string;
  title?: string;
  reason?: string;
  start?: string;
  end?: string;
  startsAt?: string;
  endsAt?: string;
  lawyerId?: string;
  lawyerName?: string;
  location?: string;
  mode?: string;
  type?: string;
  status?: string;
};

type MessageItem = {
  id?: string;
  text?: string;
  body?: string;
  preview?: string;
  senderName?: string;
  name?: string;
  peerId?: string;
  initials?: string;
  sentAt?: string;
  createdAt?: string;
  time?: string;
};

type ClientNoteItem = {
  id?: string;
  title?: string;
  details?: string;
  matter?: string;
  type?: string;
  status?: string;
  date?: string;
  dueAt?: string;
  createdAt?: string;
  lawyerName?: string;
};

type ClientDashboardResponse = {
  stats?: DashboardStats;
  cases?: CaseItem[];
  appointments?: AppointmentItem[];
  notes?: ClientNoteItem[];
  recentMessages?: MessageItem[];
};

type LawyerItem = {
  practiceAreas?: string[];
  id: string;
  name?: string;
  type?: string;
  area?: string;
  city?: string;
  bio?: string;
  firmName?: string;
  image?: string;
  price?: string | number;
  rating?: string | number;
};

type LawyersResponse = {
  lawyers?: LawyerItem[];
};

type LawyerDetail = {
  id?: string;
  name?: string;
  type?: string;
  area?: string;
  city?: string;
  bio?: string;
  about?: unknown;
  firmName?: string;
  image?: string;
  price?: string | number;
  fee?: string | number;
  practiceAreas?: unknown;
  acceptingNewClients?: unknown;
  availability?: unknown;
  verified?: unknown;
};

type LawyerDetailResponse = {
  lawyer?: LawyerDetail;
};

type AppointmentContact = {
  id: string;
  name?: string;
  role?: string;
  image?: string;
  firmName?: string;
  lastMessageAt?: string;
  initials?: string;
};

type ContactsResponse = {
  contacts?: AppointmentContact[];
};

type AvailabilitySlot = {
  start?: string;
  end?: string;
  available?: boolean;
};

type AvailabilityResponse = {
  slots?: AvailabilitySlot[];
};

type AppointmentsResponse = {
  appointments?: AppointmentItem[];
};

type BookingResponse = {
  appointment?: AppointmentItem;
};

type ChatConversation = {
  id?: string;
  kind?: string;
  peerId?: string;
  lastMessagePreview?: string;
};

type AvailabilityRow = {
  day: string;
  start: string;
  end: string;
  enabled: string;
};

function errorMessage(error: unknown, fallback = "Unable to complete the request"): string {
  return error instanceof Error && error.message ? error.message : fallback;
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

function timeOrDash(value: unknown): string {
  const raw = textOrDash(value);
  if (raw === "—") return raw;
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? raw : date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function dateTimeOrDash(value: unknown): string {
  const raw = textOrDash(value);
  if (raw === "—") return raw;
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return raw;
  return `${date.toLocaleDateString([], { day: "numeric", month: "short" })} · ${date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
}

function dayKey(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function startOf(item: AppointmentItem): string {
  return String(item.start || item.startsAt || "");
}

function caseTitle(item: CaseItem): string {
  return textOrDash(item.title || item.name || item.caseTitle);
}

function caseSubtitle(item: CaseItem): string {
  const lawyer = String(item.lawyerName || item.lawyer || "");
  const updated = item.updatedAt ? `updated ${dateOrDash(item.updatedAt)}` : "";
  const reference = String(item.caseNumber || item.number || item.reference || "");
  return [reference, lawyer, updated].filter(Boolean).join(" · ") || "—";
}

function appointmentSubtitle(item: AppointmentItem): string {
  const when = dateTimeOrDash(startOf(item));
  const mode = String(item.mode || item.type || "");
  const lawyer = String(item.lawyerName || "");
  return [when, mode, lawyer].filter(Boolean).join(" · ") || "—";
}

function messageSender(item: MessageItem): string {
  return textOrDash(item.senderName || item.name || item.peerId);
}

function messagePreview(item: MessageItem): string {
  return textOrDash(item.text || item.preview || item.body);
}

function messageMoment(item: MessageItem): string {
  return textOrDash(item.sentAt || item.createdAt || item.time);
}

function statusTone(status: string): string {
  const value = status.toLowerCase();
  if (/(confirm|completed|complete|approved|active|paid|verified)/.test(value)) return "ok";
  if (/(pending|awaiting|action|due|cancel|draft)/.test(value)) return "w";
  return "";
}

function statusPill(status: string): string {
  return `pill ${statusTone(status)}`.trim();
}

function realRating(value: unknown): number | null {
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number) || number <= 0) return null;
  return Math.min(5, Math.max(0, number));
}

function detailText(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) {
    const values = value.map((item) => detailText(item)).filter((item) => item !== "—");
    return values.length ? values.join(", ") : "—";
  }
  if (typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).map(([key, item]) => `${key}: ${detailText(item)}`);
    return entries.length ? entries.join(" · ") : "—";
  }
  return String(value);
}

function availabilityRows(value: unknown): AvailabilityRow[] {
  if (value === null || value === undefined || value === "") return [];
  const toRow = (day: unknown, entry: unknown, index: number): AvailabilityRow => {
    if (entry && typeof entry === "object" && !Array.isArray(entry)) {
      const record = entry as Record<string, unknown>;
      return {
        day: textOrDash(day ?? record.day ?? record.label ?? record.name ?? `Slot ${index + 1}`),
        start: textOrDash(record.start ?? record.from ?? record.startTime),
        end: textOrDash(record.end ?? record.to ?? record.endTime),
        enabled: detailText(record.enabled ?? record.available ?? record.isEnabled ?? true),
      };
    }
    return {
      day: textOrDash(day ?? `Slot ${index + 1}`),
      start: detailText(entry),
      end: "—",
      enabled: "—",
    };
  };
  if (Array.isArray(value)) {
    return value.map((entry, index) => {
      const record = entry && typeof entry === "object" && !Array.isArray(entry) ? entry as Record<string, unknown> : null;
      return toRow(record?.day ?? record?.label ?? record?.name ?? index + 1, entry, index);
    });
  }
  if (typeof value === "object") {
    return Object.entries(value as Record<string, unknown>).map(([day, entry], index) => toRow(day, entry, index));
  }
  return [toRow("Availability", value, 0)];
}

function uniqueAppointments(items: AppointmentItem[]): AppointmentItem[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = String(item.id || `${startOf(item)}|${item.lawyerId || ""}`);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function monthCells(date: Date): (number | null)[] {
  const year = date.getFullYear();
  const month = date.getMonth();
  const offset = (new Date(year, month, 1).getDay() + 6) % 7;
  const total = new Date(year, month + 1, 0).getDate();
  return [...Array<number | null>(offset).fill(null), ...Array.from({ length: total }, (_, index) => index + 1)];
}

function monthDate(value: string): Date {
  const parts = value.split("-");
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const now = new Date();
  return new Date(Number.isFinite(year) && year > 0 ? year : now.getFullYear(), Number.isFinite(month) && month > 0 ? month - 1 : now.getMonth(), 1);
}

function usePolledData<T>(url: string) {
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
      if (live.current && token === generation.current) setError(errorMessage(requestError));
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
  }, [url, load]);

  return { data, error, loading, reload: load };
}

function DashboardView({ first, onNavigate }: { first: string; onNavigate: (key: string) => void }) {
  const { data, error, loading } = usePolledData<ClientDashboardResponse>("/api/dashboard/client");
  const stats = data?.stats;
  const cases = Array.isArray(data?.cases) ? data.cases : [];
  const appointments = Array.isArray(data?.appointments) ? data.appointments : [];
  const notes = Array.isArray(data?.notes) ? data.notes : [];
  const messages = Array.isArray(data?.recentMessages) ? data.recentMessages : [];
  const go = (key: string) => (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    onNavigate(key);
  };

  return (
    <>
      <SectionHead title={<>Welcome back, <span data-user-first>{first}</span></>} sub="Here is where your matters stand today." action={<Link className="btn p" href="#chat" onClick={go("chat")}>Ask the legal AI</Link>} />
      {error ? <p className="notice">{error}</p> : null}
      <div className="grid g4">
        <div className="card stat"><span>Active cases</span><b>{textOrDash(stats?.activeCases)}</b></div>
        <div className="card stat"><span>Next appointment</span><b>{dateTimeOrDash(stats?.nextAppointment)}</b></div>
        <div className="card stat"><span>Unread messages</span><b>{textOrDash(stats?.unreadMessages)}</b></div>
        <div className="card stat"><span>Balance due</span><b>{textOrDash(stats?.balanceDue)}</b></div>
      </div>
      <div className="grid g2" style={{ marginTop: 16 }}>
        <div className="card">
          <h3>Cases Progress <Link href="#cases" onClick={go("cases")}>View all</Link></h3>
          {loading ? <p className="mut">Loading cases…</p> : cases.length ? cases.map((item, index) => {
            const status = String(item.status || "");
            const progress = typeof item.progress === "number" && Number.isFinite(item.progress) ? Math.min(100, Math.max(0, item.progress)) : null;
            return (
              <div className="row" key={String(item.id || index)}>
                <div className="g">
                  <p>{caseTitle(item)}</p>
                  <small>{caseSubtitle(item)}</small>
                  {progress !== null ? <div className="bar"><i style={{ width: `${progress}%` }} /></div> : null}
                  {progress !== null ? <small>{progress}% complete</small> : null}
                </div>
                {status ? <span className={statusPill(status)}>{status}</span> : null}
              </div>
            );
          }) : <p className="empty">No cases yet</p>}
        </div>
        <div className="card">
          <h3><Link href="#appointments" onClick={go("appointments")}>Upcoming</Link> <Link href="#appointments" onClick={go("appointments")}>Book</Link></h3>
          {loading ? <p className="mut">Loading appointments…</p> : appointments.length ? appointments.map((item, index) => (
            <div className="row" key={String(item.id || index)}>
              <div className="g">
                <p>{textOrDash(item.title || item.reason)}</p>
                <small>{appointmentSubtitle(item)}</small>
              </div>
              {item.status ? <span className={statusPill(String(item.status))}>{item.status}</span> : null}
            </div>
          )) : <p className="empty">No appointments yet</p>}
        </div>
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <h3>Recent messages <Link href="#messages" onClick={go("messages")}>Open inbox</Link></h3>
        {loading ? <p className="mut">Loading messages…</p> : messages.length ? messages.map((item, index) => (
          <div className="row" key={String(item.id || index)}>
            <span className="av">{item.initials || initials(messageSender(item))}</span>
            <div className="g">
              <p>{messageSender(item)}</p>
              <small>{messagePreview(item)}</small>
            </div>
            <small>{messageMoment(item)}</small>
          </div>
        )) : <p className="empty">No messages yet</p>}
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <h3>Notes from your lawyer</h3>
        {loading ? <p className="mut">Loading notes…</p> : notes.length ? notes.map((item, index) => (
          <div className="row" key={String(item.id || index)}>
            <div className="g">
              <p>{textOrDash(item.title)}</p>
              <small>{item.type || "Case note"}{item.matter ? ` · ${item.matter}` : ""}{item.dueAt ? ` · due ${dateTimeOrDash(item.dueAt)}` : ""}</small>
              {item.details ? <small>{item.details}</small> : null}
            </div>
            <span className={statusPill(String(item.status || "Shared"))}>{item.status || "Shared"}</span>
          </div>
        )) : <p className="empty">No shared notes yet</p>}
      </div>
    </>
  );
}

function LawyerDetailDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const detail = usePolledData<LawyerDetailResponse>(`/api/lawyers/${encodeURIComponent(id)}`);
  const profile = detail.data?.lawyer;
  const detailRows: { label: string; value: unknown }[] = [
    { label: "Type", value: profile?.type },
    { label: "Area", value: profile?.area },
    { label: "City", value: profile?.city },
    { label: "Firm", value: profile?.firmName },
    { label: "Fee", value: profile?.fee || profile?.price },
    { label: "Practice areas", value: profile?.practiceAreas },
    { label: "Accepting new clients", value: profile?.acceptingNewClients },
    { label: "Verification", value: profile?.verified },
  ];
  const availability = availabilityRows(profile?.availability);

  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [onClose]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="card modal-card" role="dialog" aria-modal="true" aria-label="Lawyer details" onClick={(event) => event.stopPropagation()}>
        <h3>{textOrDash(profile?.name)} <button className="btn" type="button" onClick={onClose}>Close</button></h3>
        {detail.error ? <p className="notice">{detail.error}</p> : null}
        {detail.loading ? <p className="mut">Loading details…</p> : null}
        <div className="detail-grid">
          {detailRows.map((row) => (
            <div className="detail-row" key={row.label}>
              <small>{row.label}</small>
              <b>{detailText(row.value)}</b>
            </div>
          ))}
        </div>
        {availability.length ? (
          <>
            <p className="mut">Availability</p>
            <div className="availability-table-wrap">
              <table className="availability-table">
                <thead>
                  <tr><th scope="col">Day</th><th scope="col">Start</th><th scope="col">End</th><th scope="col">Available</th></tr>
                </thead>
                <tbody>
                  {availability.map((row, index) => (
                    <tr key={`${row.day}-${index}`}>
                      <td>{row.day}</td><td>{row.start}</td><td>{row.end}</td><td>{row.enabled}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : null}
        <p className="mut">Bio</p>
        <p>{textOrDash(profile?.bio)}</p>
        <p className="mut">About</p>
        <p>{detailText(profile?.about)}</p>
      </div>
    </div>
  );
}

function LawyersView({ onBook, onMessage }: { onBook: (id: string) => void; onMessage: (id: string) => Promise<void> | void }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All");
  const [detailId, setDetailId] = useState("");
  const [messageBusyId, setMessageBusyId] = useState("");
  const { data, error, loading, reload } = usePolledData<LawyersResponse>("/api/lawyers");

  const lawyers = useMemo(() => Array.isArray(data?.lawyers) ? data.lawyers : [], [data]);
  const areas = useMemo(() => ["All", ...Array.from(new Set(lawyers.flatMap((lawyer) => lawyer.practiceAreas || [lawyer.area || ""]).filter(Boolean)))], [lawyers]);
  const activeFilter = filter !== "All" && !areas.includes(filter) ? "All" : filter;

  const filtered = useMemo(() => {
    const needle = query.toLowerCase().trim();
    return lawyers.filter((lawyer) => {
      const inArea = activeFilter === "All" || (lawyer.practiceAreas || [lawyer.area]).includes(activeFilter);
      const matches = !needle || [lawyer.name, ...(lawyer.practiceAreas || [lawyer.area]), lawyer.city, lawyer.type, lawyer.bio, lawyer.firmName]
        .some((value) => String(value || "").toLowerCase().includes(needle));
      return inArea && matches;
    });
  }, [lawyers, query, activeFilter]);

  return (
    <>
      <SectionHead title="Find a lawyer" sub="Verified lawyers matched to your issue." action={<button className="btn" type="button" onClick={() => void reload()}>Refresh</button>} />
      <div className="grid g2 lawyer-search">
        <input id="lawyer-q" aria-label="Search lawyers" placeholder="Search by name, practice area or city…" autoComplete="off" value={query} onChange={(event) => setQuery(event.target.value)} />
      </div>
      <div className="chips">
        {areas.map((area) => (
          <button key={area} type="button" className={`chip ${activeFilter === area ? "on" : ""}`} onClick={() => setFilter(area)}>{area}</button>
        ))}
      </div>
      {error ? <p className="notice">{error}</p> : null}
      <div id="lawyer-list" className="grid g2 lawyer-grid">
        {loading ? <div className="card"><p className="mut">Loading professionals…</p></div> : filtered.length ? filtered.map((lawyer) => {
          const rating = realRating(lawyer.rating);
          const rounded = rating === null ? 0 : Math.round(rating);
          const tags = [lawyer.type, lawyer.city, lawyer.firmName].filter((value) => Boolean(String(value || "").trim()));
          return (
            <div className="card lawyer-card" key={String(lawyer.id || lawyer.name)}>
              <div className="lw">
                <span className="av">{lawyer.image ? <img src={lawyer.image} alt="" /> : initials(lawyer.name || "")}</span>
                <div>
                  <p style={{ fontWeight: 700, fontSize: 17 }}>{textOrDash(lawyer.name)}</p>
                  <p className="mut">{[lawyer.practiceAreas?.join(", ") || lawyer.area, lawyer.price].filter((value) => Boolean(String(value || "").trim())).join(" · ") || "—"}</p>
                  {rating !== null ? <p><span className="stars">{"★".repeat(rounded)}{"☆".repeat(5 - rounded)}</span> <span className="mut">{rating}</span></p> : null}
                </div>
              </div>
              <p>{textOrDash(lawyer.bio)}</p>
              {tags.length ? <div className="tags">{tags.map((tag) => <span className="tag" key={String(tag)}>{tag}</span>)}</div> : null}
              <div className="lawyer-actions">
                <button className="btn p" type="button" onClick={() => onBook(lawyer.id)}>Book</button>
                <button
                  className="btn"
                  type="button"
                  disabled={messageBusyId === lawyer.id}
                  onClick={() => {
                    setMessageBusyId(lawyer.id);
                    void Promise.resolve(onMessage(lawyer.id)).finally(() => setMessageBusyId(""));
                  }}
                >Message</button>
                <button className="btn" type="button" onClick={() => setDetailId(lawyer.id)}>Details</button>
              </div>
            </div>
          );
        }) : <EmptyState title="No professionals found." text="Try another search." />}
      </div>
      {detailId ? <LawyerDetailDialog key={detailId} id={detailId} onClose={() => setDetailId("")} /> : null}
    </>
  );
}

function AppointmentRows({ items }: { items: AppointmentItem[] }) {
  return (
    <>
      {items.map((item, index) => {
        const status = String(item.status || "");
        return (
          <div className="row" key={String(item.id || index)}>
            <div className="g">
              <p>{textOrDash(item.title || item.reason)}</p>
              <small>{appointmentSubtitle(item)}{item.location ? ` · ${item.location}` : ""}</small>
            </div>
            {status ? <span className={statusPill(status)}>{status}</span> : null}
          </div>
        );
      })}
    </>
  );
}

function AppointmentsView({ peerId }: { peerId: string }) {
  const [selectedId, setSelectedId] = useState(peerId);
  const [selectedDate, setSelectedDate] = useState(() => dayKey(new Date()));
  const [slotSelection, setSlotSelection] = useState<{ id: string; date: string; start: string }>({ id: "", date: dayKey(new Date()), start: "" });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [added, setAdded] = useState<AppointmentItem[]>([]);
  const appointmentsApi = usePolledData<AppointmentsResponse>("/api/appointments");
  const reloadAppointments = appointmentsApi.reload;
  const contactsApi = usePolledData<ContactsResponse>("/api/appointments/contacts");
  const availabilityUrl = selectedId
    ? `/api/appointments/availability?lawyerId=${encodeURIComponent(selectedId)}&date=${encodeURIComponent(selectedDate)}`
    : "/api/appointments/availability?lawyerId=none&date=none";
  const availabilityApi = usePolledData<AvailabilityResponse>(availabilityUrl);

  const contacts = Array.isArray(contactsApi.data?.contacts) ? contactsApi.data.contacts : [];
  const selectedContact = contacts.find((contact) => contact.id === selectedId);
  const booked = useMemo(() => uniqueAppointments([...added, ...(Array.isArray(appointmentsApi.data?.appointments) ? appointmentsApi.data.appointments : [])]), [added, appointmentsApi.data]);
  const dayBooked = booked.filter((item) => dayKey(startOf(item)) === selectedDate);
  const slots = Array.isArray(availabilityApi.data?.slots) ? availabilityApi.data.slots : [];
  const activeSlotKey = slotSelection.id === selectedId && slotSelection.date === selectedDate ? slotSelection.start : "";
  const chosenSlot = slots.find((slot) => String(slot.start || "") === activeSlotKey && slot.available !== false);
  const currentMonth = useMemo(() => monthDate(selectedDate), [selectedDate]);

  const chooseDate = (value: string) => {
    setSelectedDate(value);
    setSlotSelection({ id: "", date: value, start: "" });
  };

  const chooseContact = (id: string) => {
    setSelectedId(id);
    setSlotSelection({ id: "", date: selectedDate, start: "" });
    setNotice("");
  };

  const confirm = useCallback(async () => {
    if (!selectedId || !chosenSlot || !chosenSlot.end || busy) return;
    setBusy(true);
    setNotice("");
    try {
      const result = await postJson<BookingResponse>("/api/appointments", {
        lawyerId: selectedId,
        start: chosenSlot.start,
        end: chosenSlot.end,
      });
      const created = result.appointment;
      if (created) setAdded((previous) => uniqueAppointments([created, ...previous]));
      setNotice(created?.start ? `Booked ${dateTimeOrDash(created.start)}` : "Booking confirmed");
      setSlotSelection({ id: "", date: selectedDate, start: "" });
      void reloadAppointments();
    } catch (requestError) {
      setNotice(errorMessage(requestError, "Unable to book this time"));
    } finally {
      setBusy(false);
    }
  }, [selectedId, chosenSlot, busy, reloadAppointments, selectedDate]);

  const errors = [contactsApi.error, appointmentsApi.error].filter(Boolean);
  if (selectedId) errors.push(availabilityApi.error);

  return (
    <>
      <SectionHead title="Appointments" sub="Pick a day and a time with your lawyer." />
      {errors.length || notice ? <p className="notice">{[errors.join(" "), notice].filter(Boolean).join(" ")}</p> : null}
      <div className="grid g2">
        <div className="card">
          <h3>{currentMonth.toLocaleDateString([], { month: "long", year: "numeric" })}</h3>
          <div className="cal">
            {WEEKDAYS.map((day, index) => <button className="d" type="button" tabIndex={-1} key={`${day}-${index}`}>{day}</button>)}
            {monthCells(currentMonth).map((day, index) => day === null
              ? <span key={`blank-${index}`} />
              : (
                <button
                  type="button"
                  key={day}
                  className={selectedDate === dayKey(new Date(currentMonth.getFullYear(), currentMonth.getMonth(), day)) ? "on" : ""}
                  onClick={() => chooseDate(dayKey(new Date(currentMonth.getFullYear(), currentMonth.getMonth(), day)))}
                >{day}</button>
              ))}
          </div>
          {selectedId ? (
            <>
              <p className="mut" style={{ marginTop: 14 }}>Timetable for {textOrDash(selectedContact?.name || selectedId)}</p>
              {availabilityApi.loading ? <p className="mut">Loading times…</p> : slots.length ? (
                <div className="slots">
                  {slots.map((slot, index) => (
                    <button
                      type="button"
                      key={`${String(slot.start)}-${index}`}
                      className={activeSlotKey === String(slot.start) ? "on" : ""}
                      disabled={slot.available === false}
                      onClick={() => setSlotSelection({ id: selectedId, date: selectedDate, start: String(slot.start || "") })}
                    >{timeOrDash(slot.start)}</button>
                  ))}
                </div>
              ) : <p className="empty">No times available for this day</p>}
              <p style={{ marginTop: 16 }}><button className="btn p" type="button" disabled={busy || !chosenSlot} onClick={() => void confirm()}>Confirm booking</button></p>
            </>
          ) : (
            <>
              <h3 style={{ marginTop: 18 }}>Booked times</h3>
              {dayBooked.length ? <AppointmentRows items={dayBooked} /> : <p className="empty">No meetings for this day</p>}
            </>
          )}
        </div>
        <div className="card">
          <h3>Upcoming</h3>
          {contactsApi.loading ? <p className="mut">Loading contacts…</p> : contacts.length ? contacts.map((contact) => (
            <button
              type="button"
              key={contact.id}
              className={`row contact-row ${selectedId === contact.id ? "on" : ""}`}
              onClick={() => chooseContact(contact.id)}
            >
              <span className="av">{contact.image ? <img src={contact.image} alt="" /> : contact.initials || initials(contact.name || "")}</span>
              <div className="g">
                <p>{textOrDash(contact.name)}</p>
                <small>{[contact.role, contact.firmName, dateTimeOrDash(contact.lastMessageAt)].filter((value) => Boolean(String(value || "").trim())).join(" · ") || "—"}</small>
              </div>
            </button>
          )) : <p className="empty">No contacts yet</p>}
          <h3 style={{ marginTop: 18 }}>Booked</h3>
          {booked.length ? <AppointmentRows items={booked} /> : <p className="empty">No appointments yet</p>}
        </div>
      </div>
    </>
  );
}

export function ClientDashboard() {
  const id = useDashboardIdentity("client");
  const { collapsed, toggle } = useSidebar();
  const [route, setRoute] = useState("dashboard");
  const [peerId, setPeerId] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const sync = () => {
      const url = new URL(window.location.href);
      const hash = url.hash.slice(1) || "dashboard";
      setRoute(NAV_KEYS.has(hash) ? hash : "dashboard");
      setPeerId(url.searchParams.get("peer") || "");
      window.scrollTo(0, 0);
    };
    void Promise.resolve().then(sync);
    window.addEventListener("hashchange", sync);
    window.addEventListener("popstate", sync);
    return () => {
      window.removeEventListener("hashchange", sync);
      window.removeEventListener("popstate", sync);
    };
  }, []);

  const navigate = useCallback((key: string, nextPeerId = peerId) => {
    const target = NAV_KEYS.has(key) ? key : "dashboard";
    const url = new URL(window.location.href);
    if (nextPeerId) url.searchParams.set("peer", nextPeerId);
    else url.searchParams.delete("peer");
    url.hash = target;
    window.history.pushState(null, "", url);
    setPeerId(nextPeerId);
    setRoute(target);
    window.scrollTo(0, 0);
  }, [peerId]);

  const ensureGreetingConversation = useCallback(async (targetPeerId: string) => {
    const listed = await fetchJson<{ conversations?: ChatConversation[] }>("/api/chat/conversations", { cache: "no-store" });
    const match = (Array.isArray(listed.conversations) ? listed.conversations : [])
      .find((conversation) => conversation.kind !== "ai" && conversation.peerId === targetPeerId);
    if (match?.id) return { id: match.id, hasMessages: Boolean(String(match.lastMessagePreview || "").trim()) };
    const created = await postJson<{ conversation?: { id?: string } }>("/api/chat/conversations", { kind: "p2p", peerId: targetPeerId });
    if (!created.conversation?.id) throw new Error("Conversation unavailable");
    return { id: created.conversation.id, hasMessages: false };
  }, []);

  const sendGreeting = useCallback(async (targetPeerId: string) => {
    const conversation = await ensureGreetingConversation(targetPeerId);
    if (conversation.hasMessages) return;
    await postJson("/api/chat/messages/send", {
      conversationId: conversation.id,
      text: "Hello, I would like to discuss my legal matter with you.",
      messageType: "text",
      source: "find-a-lawyer",
    });
  }, [ensureGreetingConversation]);

  const openPeerSection = useCallback(async (targetPeerId: string, key: "appointments" | "messages") => {
    setNotice("");
    if (key === "messages") {
      try {
        await sendGreeting(targetPeerId);
      } catch {
        setNotice("Conversation opened, but the greeting could not be sent.");
      }
    }
    navigate(key, targetPeerId);
  }, [navigate, sendGreeting]);

  const user = id.user;

  const content = useMemo(() => {
    if (!id.ready) return <div className="card empty"><p>Loading…</p></div>;
    if (route === "chat") return (
      <>
        <SectionHead title="AI legal assistant" sub="Plain-language answers. Not a substitute for a lawyer." />
        <ChatPanel kind="ai" user={user} />
      </>
    );
    if (route === "legal-ai") return (
      <LegalAiWorkspace
        role="client"
        onForwardReport={() => navigate("inquiries")}
      />
    );
    if (route === "lawyers") return (
      <LawyersView
        onBook={(lawyerId) => { void openPeerSection(lawyerId, "appointments"); }}
        onMessage={(lawyerId) => openPeerSection(lawyerId, "messages")}
      />
    );
    if (route === "appointments") return <AppointmentsView key={peerId} peerId={peerId} />;
    if (route === "cases") return <CasesDocumentsView user={user} />;
    if (route === "inquiries") return <ClientInquiriesView />;
    if (route === "messages") return (
      <>
        <SectionHead title="Messages" sub="Secure conversations with your lawyers." />
        {notice ? <p className="notice">{notice}</p> : null}
        <ChatPanel kind="p2p" user={user} initialPeerId={peerId} />
      </>
    );
    if (route === "payments") return <><SectionHead title="Payments & reviews" sub="Invoices, receipts and feedback for your lawyers." /><EmptyState title="No data yet" text="Records will appear here when they are available." /></>;
    return <DashboardView first={id.first} onNavigate={navigate} />;
  }, [id.ready, id.first, route, user, peerId, notice, navigate, openPeerSection]);

  return (
    <DashboardShell pageClass="page-client-dashboard" bodyClass="page-client-dashboard-body" collapsed={collapsed} onToggle={toggle} nav={NAV} active={route} onNavigate={navigate} userName={id.name} userRole={id.roleLabel} userInitials={id.initials} onSignOut={() => void id.signOut()}>
      {content}
    </DashboardShell>
  );
}
