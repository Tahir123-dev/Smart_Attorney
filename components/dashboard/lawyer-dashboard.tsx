"use client";

import { useCallback, useEffect, useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { useDashboardIdentity, useSidebar } from "./identity";
import { DashboardShell, type NavItem } from "./shell";
import { ChatPanel } from "./chat";
import { LegalAiWorkspace } from "./legal-ai-workspace";
import { fetchJson, postJson } from "./client";
import { DashboardHomeView, DiaryView, EarningsView, InquiriesView } from "./lawyer-views";
import { EngagementLettersView } from "./engagement-letters";
import { EmptyState, SectionHead, Switch } from "./ui";
import { readString, type JsonRecord, type SessionUser } from "./types";

const I = {
  d: '<path d="M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z"/>',
  a: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>',
  u: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-5 15-5 16 0"/>',
  q: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12h5"/>',
  m: '<path d="M4 5h16v11H9l-5 4z"/>',
  b: '<path d="M5 3h12a2 2 0 012 2v16H7a2 2 0 01-2-2zM9 8h6M9 12h6"/>',
  s: '<path d="M4 4h10l6 6v10H4z"/><path d="M14 4v6h6M8 15l2 2 4-4"/>',
  e: '<rect x="3" y="6" width="18" height="12" rx="3"/><circle cx="12" cy="12" r="2.5"/>',
  t: '<circle cx="9" cy="8" r="3.5"/><path d="M2 20c1-5 12-5 14 0M16 5a3.5 3.5 0 010 7M19 20c0-2-1-3.500-3-4.500"/>',
};

const NAV: NavItem[] = [
  { key: "dashboard", label: "Dashboard", icon: I.d },
  { key: "chat", label: "AI chat", icon: I.a },
  { key: "legal-ai", label: "Legal AI suite", icon: I.s },
  { key: "profile", label: "Profile & availability", icon: I.u },
  { key: "inquiries", label: "Inquiries & quotes", icon: I.q },
  { key: "messages", label: "Messages", icon: I.m },
  { key: "diary", label: "Case diary", icon: I.b },
  { key: "letters", label: "Engagement letters", icon: I.s },
  { key: "earnings", label: "Earnings", icon: I.e },
  { key: "team", label: "Firm team tools", icon: I.t },
];

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const NAV_KEYS = new Set(NAV.map((item) => item.key));

type Availability = Record<string, { enabled: boolean; start: string; end: string }>;

type ProfileViewProps = {
  setUser: Dispatch<SetStateAction<SessionUser | null>>;
};

function ProfileView({ setUser }: ProfileViewProps) {
  const [status, setStatus] = useState("Loading…");
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState("");
  const [practiceAreas, setPracticeAreas] = useState("");
  const [hourlyRate, setHourlyRate] = useState("");
  const [about, setAbout] = useState("");
  const [accepting, setAccepting] = useState(false);
  const [availability, setAvailability] = useState<Availability>(() => Object.fromEntries(DAYS.map((day) => [day, { enabled: false, start: "", end: "" }])) as Availability);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const data = await fetchJson<{ profile?: JsonRecord; user?: JsonRecord }>("/api/account/profile");
        if (!active) return;
        const profile = data.profile || {};
        setName(readString(profile.name));
        setPracticeAreas(readString(profile.practiceAreas));
        setHourlyRate(readString(profile.hourlyRate));
        setAbout(readString(profile.about));
        setAccepting(profile.acceptingNewClients !== false);
        const stored = (profile.availability || {}) as Record<string, JsonRecord>;
        setAvailability(Object.fromEntries(DAYS.map((day) => {
          const slot = stored[day] || {};
          return [day, { enabled: !!slot.enabled, start: readString(slot.start), end: readString(slot.end) }];
        })) as Availability);
        setStatus("");
      } catch (e) {
        if (active) setStatus(e instanceof Error ? e.message : "Unable to load profile");
      }
    })();
    return () => { active = false; };
  }, []);

  const save = async () => {
    setSaving(true);
    setStatus("Saving…");
    try {
      const payload = Object.fromEntries(DAYS.map((day) => {
        const slot = availability[day] || { enabled: false, start: "", end: "" };
        return [day, { enabled: slot.enabled, start: slot.start.trim(), end: slot.end.trim() }];
      })) as Availability;
      const body = {
        name: name.trim(),
        profile: {
          practiceAreas: practiceAreas.trim(),
          hourlyRate: hourlyRate.trim(),
          about: about.trim(),
          availability: payload,
          acceptingNewClients: accepting,
        },
      };
      const data = await postJson<{ user?: JsonRecord }>("/api/account/profile", body);
      if (data.user) {
        setUser((prev) => ({ ...(prev || {}), ...data.user } as SessionUser));
        const w = window as Window & { IDENTITY?: JsonRecord; applyIdentity?: () => void };
        w.IDENTITY = { ...(w.IDENTITY || {}), ...data.user };
        w.applyIdentity?.();
      }
      setStatus("Saved");
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Unable to save profile");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <SectionHead title="Profile & availability" sub="How clients see you, and when they can book." action={<button className="btn p" type="button" id="profile-save" onClick={() => void save()} disabled={saving}>Save changes</button>} />
      <small className="mut" id="profile-save-status" style={{ display: "block", margin: "8px 0" }}>{status}</small>
      <div className="grid g2">
        <div className="card"><h3>Public profile</h3><div className="f">
          <div><label>Full name</label><input data-user-input data-profile="name" value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div><label>Practice areas</label><input data-profile="practiceAreas" value={practiceAreas} onChange={(e) => setPracticeAreas(e.target.value)} placeholder="Add your practice areas" /></div>
          <div><label>Hourly rate</label><input data-profile="hourlyRate" value={hourlyRate} onChange={(e) => setHourlyRate(e.target.value)} placeholder="Add your rate" /></div>
          <div><label>About</label><textarea data-profile="about" rows={5} value={about} onChange={(e) => setAbout(e.target.value)} placeholder="Tell clients about your practice" /></div>
        </div></div>
        <div className="card"><h3>Weekly availability</h3>
          {DAYS.map((day) => {
            const slot = availability[day] || { enabled: false, start: "", end: "" };
            return <div className="dayr" data-day={day} key={day}><b>{day}</b><input data-profile-start value={slot.start} placeholder="Start" onChange={(e) => setAvailability((prev) => ({ ...prev, [day]: { ...prev[day], start: e.target.value } }))} /><input data-profile-end value={slot.end} placeholder="End" onChange={(e) => setAvailability((prev) => ({ ...prev, [day]: { ...prev[day], end: e.target.value } }))} /><Switch on={slot.enabled} ariaLabel={`Available on ${day}`} onClick={() => setAvailability((prev) => ({ ...prev, [day]: { ...prev[day], enabled: !prev[day].enabled } }))} /></div>;
          })}
          <div className="tg" data-accepting style={{ marginTop: 14 }}><Switch on={accepting} ariaLabel="Accepting new clients" onClick={() => setAccepting((value) => !value)} /><span>Accepting new clients</span></div>
        </div>
      </div>
    </>
  );
}

export function LawyerDashboard() {
  const id = useDashboardIdentity("lawyer");
  const { collapsed, toggle } = useSidebar();
  const [route, setRoute] = useState("dashboard");

  useEffect(() => {
    const sync = () => {
      const hash = window.location.hash.slice(1) || "dashboard";
      setRoute(NAV_KEYS.has(hash) ? hash : "dashboard");
      window.scrollTo(0, 0);
    };
    void Promise.resolve().then(sync);
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);

  const navigate = useCallback((key: string) => {
    window.location.hash = key;
    setRoute(key);
    window.scrollTo(0, 0);
  }, []);

  const user = id.user;
  const roleLabel = readString(user?.role) === "firm" ? "Firm" : "Lawyer";

  const content = useMemo(() => {
    if (!id.ready) return <div className="card empty"><p>Loading…</p></div>;
    if (route === "chat") return <><SectionHead title="Legal AI" sub="Ask questions and send documents, images or recordings." /><ChatPanel kind="ai" user={user} /></>;
    if (route === "legal-ai") return <LegalAiWorkspace role="lawyer" />;
    if (route === "profile") return <ProfileView setUser={id.setUser} />;
    if (route === "inquiries") return <InquiriesView />;
    if (route === "messages") return (
      <>
        <SectionHead title="Messages" sub="Secure conversations with your clients." />
        <ChatPanel kind="p2p" user={user} />
      </>
    );
    if (route === "diary") return <DiaryView />;
    if (route === "letters") return <EngagementLettersView />;
    if (route === "earnings") return <EarningsView />;
    if (route === "team") return <><SectionHead title="Firm team tools" sub="Manage lawyers, assistants and workload." /><EmptyState title="No data yet" text="Records will appear here when they are available." /></>;
    return <DashboardHomeView firstName={id.first} navigate={navigate} />;
  }, [id.ready, id.first, id.setUser, navigate, route, user]);

  return (
    <DashboardShell pageClass="page-lawyer-dashboard" bodyClass="page-lawyer-dashboard-body" collapsed={collapsed} onToggle={toggle} nav={NAV} active={route} onNavigate={navigate} subtitle="Lawyer & firm" userName={id.name} userRole={roleLabel} userInitials={id.initials} onSignOut={() => void id.signOut()}>
      {content}
    </DashboardShell>
  );
}
