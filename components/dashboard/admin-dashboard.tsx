"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ADMIN_EMAIL, useDashboardIdentity, useSidebar } from "./identity";
import { DashboardShell, type NavItem } from "./shell";
import { AiSettingsView } from "./ai-settings";
import { AuditView } from "./audit-log";
import { fetchJson, postJson } from "./client";
import { EmptyState, Pill, SectionHead, Switch } from "./ui";
import {
  fmtDate,
  readArray,
  readNumber,
  readString,
  type AdminUser,
  type ContentItem,
  type JsonRecord,
  type VerificationUser,
} from "./types";

const I = {
  d: '<path d="M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z"/>',
  u: '<circle cx="9" cy="8" r="3.5"/><path d="M2 20c1-5 12-5 14 0M17 6a3 3 0 010 6M20 20c0-2-1-3-3-4"/>',
  v: '<path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z"/><path d="M8.500 12l2.500 2.500 4.500-5"/>',
  p: '<rect x="3" y="6" width="18" height="12" rx="3"/><path d="M3 10h18"/>',
  k: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>',
  c: '<path d="M4 4h10l6 6v10H4z"/><path d="M14 4v6h6"/>',
  t: '<rect x="2" y="8" width="20" height="8" rx="4"/><circle cx="16" cy="12" r="2.500"/>',
  a: '<path d="M5 3h12a2 2 0 012 2v16H7a2 2 0 01-2-2zM9 8h6M9 12h6M9 16h4"/>',
};

const NAV: NavItem[] = [
  { key: "dashboard", label: "Dashboard", icon: I.d },
  { key: "users", label: "Users & lawyers", icon: I.u },
  { key: "verify", label: "Verifications", icon: I.v },
  { key: "payments", label: "Payments & disputes", icon: I.p },
  { key: "kb", label: "AI knowledge base", icon: I.k },
  { key: "content", label: "Content manager", icon: I.c },
  { key: "pricing", label: "Pricing section toggle", icon: I.t },
  { key: "audit", label: "Audit log", icon: I.a },
];

type ContentKind = "guide" | "law" | "term" | "post";

const KIND_LABELS: ContentKind[] = ["guide", "law", "term", "post"];
const ROLES = ["user", "lawyer", "firm", "admin"];

function shortInitials(value: string) {
  return value.slice(0, 2).toUpperCase();
}

function errorText(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

function UsersView({ onStats }: { onStats: (users: number, lawyers: number) => void }) {
  const [rows, setRows] = useState<AdminUser[]>([]);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState("user");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchJson<{ users?: JsonRecord[] }>("/api/admin/users");
      const users = readArray<JsonRecord>(data.users).map((u): AdminUser => ({
        email: readString(u.email),
        name: readString(u.name),
        role: readString(u.role) || "user",
        createdAt: readString(u.createdAt),
      }));
      setRows(users);
      setError("");
      onStats(users.length, users.filter((u) => u.role === "lawyer" || u.role === "firm").length);
    } catch (e) {
      setError(errorText(e, "Unable to load users"));
    } finally {
      setLoading(false);
    }
  }, [onStats]);

  useEffect(() => { void Promise.resolve().then(() => load()); }, [load]);

  const updateRole = async (targetEmail: string, nextRole: string) => {
    setMsg("Saving…");
    try {
      await postJson("/api/admin/users", { email: targetEmail, role: nextRole }, "PATCH");
      setMsg("Role updated.");
      await load();
    } catch (e) {
      setMsg(errorText(e, "Unable to update role"));
      await load();
    }
  };

  const remove = async (targetEmail: string) => {
    if (!window.confirm(`Remove ${targetEmail}?`)) return;
    setMsg("Removing…");
    try {
      await postJson("/api/admin/users", { email: targetEmail }, "DELETE");
      setMsg("User removed.");
      await load();
    } catch (e) {
      setMsg(errorText(e, "Unable to remove user"));
    }
  };

  const add = async () => {
    if (!/^\S+@\S+\.\S+$/.test(email)) { setMsg("Enter a valid email."); return; }
    setMsg("Saving…");
    try {
      await postJson("/api/admin/users", { email, name, role }, "POST");
      setEmail("");
      setName("");
      setMsg("User saved.");
      await load();
    } catch (e) {
      setMsg(errorText(e, "Unable to add user"));
    }
  };

  return (
    <>
      <SectionHead title="Users & lawyers" sub="Search, review and edit account roles." />
      <div className="card" style={{ marginBottom: 16 }}>
        <h3>Add or promote a user</h3>
        <div className="f" id="admin-add">
          <div className="grid g2">
            <div><label>Email</label><input id="au-email" type="email" placeholder="name@example.com" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
            <div><label>Name</label><input id="au-name" placeholder="Full name" value={name} onChange={(e) => setName(e.target.value)} /></div>
          </div>
          <div>
            <label>Role</label>
            <select id="au-role" value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="user">Client</option>
              <option value="lawyer">Lawyer</option>
              <option value="firm">Firm</option>
              <option value="admin">Admin</option>
            </select>
          </div>
          <button className="btn p" id="au-add" type="button" onClick={() => void add()}>Add / update user</button>
          <p className="mut" id="au-msg">{msg}</p>
        </div>
      </div>
      <div className="card">
        <div className="big"><h3 style={{ margin: 0 }}>Accounts</h3><button className="btn" type="button" id="au-refresh" onClick={() => void load()}>Refresh</button></div>
        <table className="tbl">
          <tbody><tr><th>Name</th><th>Email</th><th>Role</th><th>Joined</th><th /></tr></tbody>
          <tbody id="au-list">
            {error ? <tr><td colSpan={5} className="mut">{error}</td></tr> : loading ? <tr><td colSpan={5} className="mut">Loading…</td></tr> : rows.map((u) => {
              const owner = u.email.toLowerCase() === ADMIN_EMAIL;
              return (
                <tr key={u.email}>
                  <td><span style={{ display: "inline-flex", gap: 10, alignItems: "center" }}><span className="av" style={{ width: 30, height: 30, fontSize: 12 }}>{shortInitials(u.name || u.email || "?")}</span>{u.name || "—"}</span></td>
                  <td>{u.email}</td>
                  <td>
                    <select data-role-email={u.email} aria-label={`Role for ${u.email}`} value={u.role} onChange={(e) => void updateRole(u.email, e.target.value)}>
                      {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
                    </select>
                  </td>
                  <td>{fmtDate(u.createdAt)}</td>
                  <td>{owner ? <Pill tone="ok">Owner</Pill> : <button className="btn" data-del-email={u.email} onClick={() => void remove(u.email)}>Remove</button>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

function VerifyView({ onCount }: { onCount: (n: number) => void }) {
  const [rows, setRows] = useState<VerificationUser[]>([]);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchJson<{ users?: JsonRecord[] }>("/api/admin/verifications");
      const users = readArray<JsonRecord>(data.users).map((u): VerificationUser => ({
        email: readString(u.email),
        name: readString(u.name),
        role: readString(u.role),
        barId: readString(u.barId),
        registrationNo: readString(u.registrationNo),
        city: readString(u.city),
      }));
      setRows(users);
      setError("");
      onCount(users.length);
    } catch (e) {
      setError(errorText(e, "Unable to load verifications"));
    } finally {
      setLoading(false);
    }
  }, [onCount]);

  useEffect(() => { void Promise.resolve().then(() => load()); }, [load]);

  const update = async (email: string, status: "approved" | "rejected") => {
    if (status === "rejected" && !window.confirm(`Reject ${email}?`)) return;
    setMsg("Saving…");
    try {
      await postJson("/api/admin/verifications", { email, status }, "PATCH");
      setMsg(status === "approved" ? "Approved." : "Rejected.");
      await load();
    } catch (e) {
      setMsg(errorText(e, "Unable to update verification"));
    }
  };

  return (
    <>
      <SectionHead title="Verifications" sub="Check bar numbers and credentials before lawyers go live." action={<button className="btn" type="button" id="vf-refresh" onClick={() => void load()}>Refresh</button>} />
      <div className="card">
        <div className="big"><h3 style={{ margin: 0 }}>Pending queue</h3><span className="pill w" id="vf-count">{rows.length} pending</span></div>
        <table className="tbl">
          <tbody><tr><th>Applicant</th><th>Type</th><th>Bar / registration</th><th>City</th><th /></tr></tbody>
          <tbody id="vf-list">
            {error ? <tr><td colSpan={5} className="mut">{error}</td></tr> : loading ? <tr><td colSpan={5} className="mut">Loading…</td></tr> : rows.length ? rows.map((u) => {
              const label = u.role === "firm" ? "Firm" : "Lawyer";
              const identifier = u.barId || u.registrationNo || "—";
              return (
                <tr key={u.email}>
                  <td><span style={{ display: "inline-flex", gap: 10, alignItems: "center" }}><span className="av" style={{ width: 30, height: 30, fontSize: 12 }}>{shortInitials(u.name || u.email || "?")}</span>{u.name || "—"}<small>{u.email}</small></span></td>
                  <td>{label}</td>
                  <td>{identifier}</td>
                  <td>{u.city || "—"}</td>
                  <td>
                    <button className="btn p" data-vf-action="approved" data-vf-email={u.email} onClick={() => void update(u.email, "approved")}>Approve</button>{" "}
                    <button className="btn" data-vf-action="rejected" data-vf-email={u.email} onClick={() => void update(u.email, "rejected")}>Reject</button>
                  </td>
                </tr>
              );
            }) : <tr><td colSpan={5} className="mut">No pending verifications.</td></tr>}
          </tbody>
        </table>
        <p className="mut" id="vf-msg">{msg}</p>
      </div>
    </>
  );
}

function ContentView({ author }: { author: string }) {
  const [kind, setKind] = useState<ContentKind>("guide");
  const [items, setItems] = useState<ContentItem[]>([]);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [loading, setLoading] = useState(true);
  const [editId, setEditId] = useState("");
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("");
  const [icon, setIcon] = useState("");
  const [banner, setBanner] = useState("");
  const [summary, setSummary] = useState("");
  const [body, setBody] = useState("");
  const [status, setStatus] = useState("published");
  const [order, setOrder] = useState("0");
  const [file, setFile] = useState<File | null>(null);

  const load = useCallback(async (k: ContentKind = kind) => {
    setLoading(true);
    try {
      const data = await fetchJson<{ items?: JsonRecord[] }>(`/api/content?all=true&kind=${encodeURIComponent(k)}`);
      setItems(readArray<JsonRecord>(data.items).map((x): ContentItem => ({
        id: readString(x.id),
        title: readString(x.title),
        kind: (readString(x.kind) as ContentKind) || k,
        category: readString(x.category),
        icon: readString(x.icon),
        bannerImage: readString(x.bannerImage),
        summary: readString(x.summary),
        body: readString(x.body),
        status: readString(x.status) || "draft",
        order: readNumber(x.order),
        updatedAt: readString(x.updatedAt),
      })));
      setError("");
    } catch (e) {
      setError(errorText(e, "Unable to load content"));
    } finally {
      setLoading(false);
    }
  }, [kind]);

  useEffect(() => { void Promise.resolve().then(() => load()); }, [load]);

  const reset = () => {
    setEditId("");
    setTitle("");
    setCategory("");
    setBanner("");
    setFile(null);
    setSummary("");
    setBody("");
    setStatus("published");
    setOrder("0");
    setMsg("");
  };

  const uploadBanner = async () => {
    if (!file) return banner.trim();
    setMsg("Uploading image…");
    const fd = new FormData();
    fd.append("file", file);
    const response = await fetch("/api/content/upload", { method: "POST", body: fd, credentials: "same-origin" });
    const data = await response.json().catch(() => ({})) as { url?: string; error?: string };
    if (!response.ok) throw new Error(data.error || "Unable to upload image");
    return readString(data.url);
  };

  const save = async () => {
    if (!title.trim() || !body.trim()) { setMsg("Title and content are required."); return; }
    setMsg("Saving…");
    try {
      const bannerImage = await uploadBanner();
      const payload = {
        kind,
        title: title.trim(),
        category: category.trim(),
        icon,
        bannerImage,
        summary: summary.trim(),
        body: body.trim(),
        status,
        order: Number(order || 0),
        author,
      };
      await postJson(editId ? `/api/content/${editId}` : "/api/content", payload, editId ? "PATCH" : "POST");
      setMsg("Saved.");
      reset();
      await load(kind);
    } catch (e) {
      setMsg(errorText(e, "Unable to save"));
    }
  };

  const del = async (id: string) => {
    if (!window.confirm("Delete this entry?")) return;
    setMsg("Deleting…");
    try {
      const response = await fetch(`/api/content/${id}`, { method: "DELETE", credentials: "same-origin" });
      const data = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(data.error || "Unable to delete");
      setMsg("Deleted.");
      await load();
    } catch (e) {
      setMsg(errorText(e, "Unable to delete"));
    }
  };

  const toggle = async (id: string, current: string) => {
    try {
      await postJson(`/api/content/${id}`, { status: current === "published" ? "draft" : "published" }, "PATCH");
      await load();
    } catch (e) {
      setMsg(errorText(e, "Unable to update"));
    }
  };

  const edit = async (id: string) => {
    try {
      const data = await fetchJson<{ items?: JsonRecord[] }>("/api/content?all=true");
      const found = readArray<JsonRecord>(data.items).find((x) => readString(x.id) === id);
      if (!found) return;
      setEditId(id);
      setKind(readString(found.kind) as ContentKind);
      setTitle(readString(found.title));
      setCategory(readString(found.category));
      setIcon(readString(found.icon));
      setBanner(readString(found.bannerImage));
      setFile(null);
      setSummary(readString(found.summary));
      setBody(readString(found.body));
      setStatus(readString(found.status));
      setOrder(String(readNumber(found.order)));
      setMsg("Editing entry.");
    } catch (e) {
      setMsg(errorText(e, "Unable to load entry"));
    }
  };

  return (
    <>
      <SectionHead title="Content manager" sub="Guides, laws & dictionary entries and blog posts." action={<button className="btn p" id="ct-new" type="button" onClick={reset}>New entry</button>} />
      <div className="tabs" id="ct-tabs">
        {["Guides", "Laws", "Dictionary", "Blog"].map((label, i) => {
          const k = KIND_LABELS[i];
          return <button key={k} className={`chip ${kind === k ? "on" : ""}`} data-kind={k} onClick={() => setKind(k)}>{label}</button>;
        })}
      </div>
      <div className="card" style={{ marginBottom: 16 }}>
        <h3>Publish an entry</h3>
        <div className="f" id="ct-form">
          <div className="grid g2">
            <div>
              <label>Type</label>
              <select id="ct-kind" value={kind} onChange={(e) => setKind(e.target.value as ContentKind)}>
                <option value="guide">Guide</option>
                <option value="law">Law</option>
                <option value="term">Dictionary term</option>
                <option value="post">Blog post</option>
              </select>
            </div>
            <div><label>Title / term</label><input id="ct-title" placeholder="e.g. Divorce process" value={title} onChange={(e) => setTitle(e.target.value)} /></div>
          </div>
          <div className="grid g2">
            <div><label>Category</label><input id="ct-category" placeholder="Family, Property…" value={category} onChange={(e) => setCategory(e.target.value)} /></div>
            <div>
              <label>Icon (fallback)</label>
              <select id="ct-icon" value={icon} onChange={(e) => setIcon(e.target.value)}>
                <option value="">None</option>
                <option value="scale">Scale</option>
                <option value="gavel">Gavel</option>
                <option value="house">House</option>
                <option value="build">Buildings</option>
                <option value="key">Key</option>
                <option value="shield">Shield</option>
                <option value="scroll">Scroll</option>
              </select>
            </div>
          </div>
          <div>
            <label>Banner image (choose one)</label>
            <div className="grid g2">
              <div><label>Hosted image URL</label><input id="ct-banner" placeholder="/assets/blog/your-banner.svg or https://…" value={banner} onChange={(e) => setBanner(e.target.value)} /></div>
              <div>
                <label>Upload from device</label>
                <input id="ct-banner-file" type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={(e) => setFile(e.target.files?.[0] || null)} />
                <small className="mut">PNG, JPG, WebP or GIF up to 5 MB. Uploaded file wins over the URL.</small>
              </div>
            </div>
            <small className="mut">Leave both blank to use the no-img placeholder.</small>
          </div>
          <div><label>Summary</label><input id="ct-summary" placeholder="Short description, shown on cards" value={summary} onChange={(e) => setSummary(e.target.value)} /></div>
          <div><label>Content</label><textarea id="ct-body" rows={5} placeholder="Write the full entry. For blog posts use h:, l: and n: lines." value={body} onChange={(e) => setBody(e.target.value)} /></div>
          <div className="grid g2">
            <div>
              <label>Status</label>
              <select id="ct-status" value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="published">Published</option>
                <option value="draft">Draft</option>
              </select>
            </div>
            <div><label>Order</label><input id="ct-order" type="number" value={order} onChange={(e) => setOrder(e.target.value)} /></div>
          </div>
          <button className="btn p" id="ct-save" type="button" onClick={() => void save()}>Save entry</button>
          <p className="mut" id="ct-msg">{msg}</p>
        </div>
      </div>
      <div className="card">
        <div className="big"><h3 style={{ margin: 0 }}>Library</h3><button className="btn" type="button" id="ct-refresh" onClick={() => void load(kind)}>Refresh</button></div>
        <table className="tbl">
          <tbody><tr><th>Title</th><th>Type</th><th>Updated</th><th>Status</th><th /></tr></tbody>
          <tbody id="ct-list">
            {error ? <tr><td colSpan={5} className="mut">{error}</td></tr> : loading ? <tr><td colSpan={5} className="mut">Loading…</td></tr> : items.length ? items.map((x) => (
              <tr key={readString(x.id)}>
                <td>{x.title}</td>
                <td>{x.kind}</td>
                <td>{fmtDate(x.updatedAt)}</td>
                <td><Pill tone={x.status === "published" ? "ok" : ""}>{x.status}</Pill></td>
                <td>
                  <button className="btn" data-edit-id={readString(x.id)} onClick={() => void edit(readString(x.id))}>Edit</button>{" "}
                  <button className="btn" data-toggle-id={readString(x.id)} data-status={x.status} onClick={() => void toggle(readString(x.id), readString(x.status))}>{x.status === "published" ? "Unpublish" : "Publish"}</button>{" "}
                  <button className="btn" data-del-id={readString(x.id)} onClick={() => void del(readString(x.id))}>Delete</button>
                </td>
              </tr>
            )) : <tr><td colSpan={5} className="mut">No entries yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

function PricingView({ on, loaded, onChange }: { on: boolean; loaded: boolean; onChange: (next: boolean) => void }) {
  return (
    <>
      <SectionHead title="Pricing section toggle" sub="Show or hide the Pricing section on the public home page." />
      <div className="card">
        <div className="big">
          <div>
            <h3 style={{ margin: 0 }}>Pricing section</h3>
            <p className="mut" id="pt">{loaded ? (on ? "On: visitors see Pricing in the page and the top navigation." : "Off: the section and its navigation link are hidden.") : "Loading current setting…"}</p>
          </div>
          <Switch on={on} className="lg" ariaLabel="Pricing section" onClick={() => onChange(!on)} />
        </div>
        <div className={`pv ${on ? "" : "off"}`} id="pv">
          <p className="mut">Home page preview</p>
          <h3 style={{ justifyContent: "center", margin: "6px 0" }}>Pricing</h3>
          <p className="mut">Plans for clients, lawyers and firms</p>
        </div>
        <p className="mut" style={{ marginTop: 14 }}>Saved on the server and applied to every visitor. This browser value is only used for the first paint.</p>
      </div>
    </>
  );
}

function DashboardView({ totalUsers, totalLawyers, pending, pricingOn, pricingLoaded }: { totalUsers: number; totalLawyers: number; pending: number; pricingOn: boolean; pricingLoaded: boolean }) {
  return (
    <>
      <SectionHead title="Platform overview" sub="Smart Attorney health across clients and lawyers." action={<Link className="btn p" href="#verify">Review verifications</Link>} />
      <div className="grid g3">
        <div className="card stat"><span>Total users</span><b id="ad-users">{totalUsers}</b></div>
        <div className="card stat"><span>Verified lawyers</span><b id="ad-lawyers">{totalLawyers}</b></div>
        <div className="card stat"><span>Pending verifications</span><b id="ad-pending">{pending}</b></div>
      </div>
      <div className="grid g2" style={{ marginTop: 16 }}>
        <div className="card">
          <h3>Needs attention</h3>
          <div className="row"><div className="g"><p>Lawyer verification queue</p><small>Review submitted bar numbers and credentials</small></div><Link className="btn" href="#verify">Review</Link></div>
        </div>
        <div className="card">
          <h3>Platform status</h3>
          <div className="row"><div className="g"><p>Pricing section on home page</p><small id="ps">{pricingLoaded ? (pricingOn ? "Visible to visitors" : "Hidden") : "Loading current setting…"}</small></div><Link className="btn" href="#pricing">Manage</Link></div>
        </div>
      </div>
    </>
  );
}

export function AdminDashboard() {
  const id = useDashboardIdentity("admin");
  const { collapsed, toggle } = useSidebar();
  const [route, setRoute] = useState("dashboard");
  const [pending, setPending] = useState(0);
  const [totalUsers, setTotalUsers] = useState(0);
  const [totalLawyers, setTotalLawyers] = useState(0);
  const [pricingOn, setPricingOn] = useState(false);
  const [pricingLoaded, setPricingLoaded] = useState(false);
  const pricingRef = useRef(false);

  useEffect(() => {
    const sync = () => {
      const hash = window.location.hash.slice(1) || "dashboard";
      setRoute(NAV.some((n) => n.key === hash) ? hash : "dashboard");
      window.scrollTo(0, 0);
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const data = await fetchJson<{ users?: JsonRecord[] }>("/api/admin/verifications");
        if (active) setPending(readArray<JsonRecord>(data.users).length);
      } catch {}
      try {
        const data = await fetchJson<{ users?: JsonRecord[] }>("/api/admin/users");
        if (!active) return;
        const users = readArray<JsonRecord>(data.users);
        setTotalUsers(users.length);
        setTotalLawyers(users.filter((u) => readString(u.role) === "lawyer" || readString(u.role) === "firm").length);
      } catch {}
    })();
    return () => { active = false; };
  }, []);

  const paintPricing = useCallback((value: boolean) => {
    pricingRef.current = value;
    setPricingOn(value);
    setPricingLoaded(true);
  }, []);

  const refreshPricing = useCallback(async () => {
    try {
      const data = await fetchJson<{ enabled?: boolean }>("/api/settings/pricing", { cache: "no-store" });
      paintPricing(data.enabled !== false);
    } catch {
      paintPricing(pricingRef.current);
    }
  }, [paintPricing]);

  useEffect(() => {
    if (route === "dashboard" || route === "pricing") void Promise.resolve().then(() => refreshPricing());
  }, [route, refreshPricing]);

  const setPricing = useCallback(async (next: boolean) => {
    const previous = pricingRef.current;
    paintPricing(next);
    try {
      const data = await postJson<{ enabled?: boolean }>("/api/settings/pricing", { enabled: !!next }, "PATCH");
      paintPricing(data.enabled !== false);
    } catch {
      paintPricing(previous);
    }
  }, [paintPricing]);

  const navigate = (key: string) => {
    window.location.hash = key;
    setRoute(key);
  };

  const nav = useMemo(() => NAV.map((n) => n.key === "verify" ? { ...n, badge: pending } : n), [pending]);
  const handleUserStats = useCallback((users: number, lawyers: number) => { setTotalUsers(users); setTotalLawyers(lawyers); }, []);
  const author = readString(id.user?.name) || "Editorial";

  const content = useMemo(() => {
    if (!id.ready) return <div className="card empty"><p>Loading…</p></div>;
    if (route === "users") return <UsersView onStats={handleUserStats} />;
    if (route === "verify") return <VerifyView onCount={setPending} />;
    if (route === "payments") return <><SectionHead title="Payments & disputes" sub="Platform transactions, payouts and refund cases." /><EmptyState title="No payment records" text="Payment and dispute data will appear here when billing is connected." /></>;
    if (route === "kb") return <AiSettingsView />;
    if (route === "content") return <ContentView author={author} />;
    if (route === "pricing") return <PricingView on={pricingOn} loaded={pricingLoaded} onChange={(next) => void setPricing(next)} />;
    if (route === "audit") return <AuditView />;
    return <DashboardView totalUsers={totalUsers} totalLawyers={totalLawyers} pending={pending} pricingOn={pricingOn} pricingLoaded={pricingLoaded} />;
  }, [id.ready, route, pending, totalUsers, totalLawyers, handleUserStats, author, pricingOn, pricingLoaded, setPricing]);

  return (
    <DashboardShell
      pageClass="page-admin-panel"
      bodyClass="page-admin-panel-body"
      collapsed={collapsed}
      onToggle={toggle}
      nav={nav}
      active={route}
      onNavigate={navigate}
      subtitle="Admin panel"
      userName={id.name}
      userRole={id.roleLabel}
      userInitials={id.initials}
      onSignOut={() => void id.signOut()}
    >
      {content}
    </DashboardShell>
  );
}
