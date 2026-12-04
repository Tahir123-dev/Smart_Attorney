"use client";

import { useEffect, useMemo, useState } from "react";
import { fetchJson, postJson } from "./client";
import { readString } from "./types";
import { Pill, SectionHead, Switch } from "./ui";

type AiSettings = {
  enabled: boolean;
  hasKey: boolean;
  keyPreview: string;
  apiBase: string;
  model: string;
  schedule: { enabled: boolean; offAt: string; onAt: string };
  active: boolean;
};

type AiUserRow = {
  email: string;
  name: string;
  role: string;
  enabled: boolean;
};

type AnalyticsUser = {
  userKey: string;
  email: string;
  label: string;
  requests: number;
  messages: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  lastUsed: string;
};

type AnalyticsEvent = {
  userKey: string;
  email: string;
  label: string;
  surface: string;
  model: string;
  messages: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  success: boolean;
  error: string;
  createdAt: string;
};

type Analytics = {
  summary: {
    requests: number;
    messages: number;
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    users: number;
    failures: number;
  };
  byUser: AnalyticsUser[];
  recent: AnalyticsEvent[];
};

function readNumber(value: unknown): number {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

function formatDate(value: string): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false });
}

export function AiSettingsView() {
  const [settings, setSettings] = useState<AiSettings | null>(null);
  const [users, setUsers] = useState<AiUserRow[]>([]);
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [range, setRange] = useState("7d");
  const [analyticsEmail, setAnalyticsEmail] = useState("");
  const [userSearch, setUserSearch] = useState("");
  const [modelDraft, setModelDraft] = useState("");
  const [offAtDraft, setOffAtDraft] = useState("");
  const [onAtDraft, setOnAtDraft] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [data, people] = await Promise.all([
          fetchJson<AiSettings>("/api/settings/ai", { cache: "no-store" }),
          fetchJson<{ users?: Record<string, unknown>[] }>("/api/settings/ai/users", { cache: "no-store" }),
        ]);
        if (!active) return;
        setSettings(data);
        setUsers(
          (Array.isArray(people.users) ? people.users : []).map((row): AiUserRow => ({
            email: readString(row.email),
            name: readString(row.name),
            role: readString(row.role),
            enabled: row.enabled !== false,
          }))
        );
      } catch (cause) {
        if (!active) return;
        setError(cause instanceof Error ? cause.message : "Unable to load AI settings");
      }
    };
    void load();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const query = new URLSearchParams({ range });
        if (analyticsEmail) query.set("email", analyticsEmail);
        const data = await fetchJson<Record<string, unknown>>(`/api/settings/ai/analytics?${query}`, { cache: "no-store" });
        if (!active) return;
        const summary = (data.summary || {}) as Record<string, unknown>;
        setAnalytics({
          summary: {
            requests: readNumber(summary.requests),
            messages: readNumber(summary.messages),
            inputTokens: readNumber(summary.inputTokens),
            outputTokens: readNumber(summary.outputTokens),
            totalTokens: readNumber(summary.totalTokens),
            users: readNumber(summary.users),
            failures: readNumber(summary.failures),
          },
          byUser: (Array.isArray(data.byUser) ? data.byUser : []).map((row): AnalyticsUser => {
            const item = row as Record<string, unknown>;
            return {
              userKey: readString(item.userKey),
              email: readString(item.email),
              label: readString(item.label),
              requests: readNumber(item.requests),
              messages: readNumber(item.messages),
              inputTokens: readNumber(item.inputTokens),
              outputTokens: readNumber(item.outputTokens),
              totalTokens: readNumber(item.totalTokens),
              lastUsed: readString(item.lastUsed),
            };
          }),
          recent: (Array.isArray(data.recent) ? data.recent : []).map((row): AnalyticsEvent => {
            const item = row as Record<string, unknown>;
            return {
              userKey: readString(item.userKey),
              email: readString(item.email),
              label: readString(item.label),
              surface: readString(item.surface),
              model: readString(item.model),
              messages: readNumber(item.messages),
              inputTokens: readNumber(item.inputTokens),
              outputTokens: readNumber(item.outputTokens),
              totalTokens: readNumber(item.totalTokens),
              success: item.success !== false,
              error: readString(item.error),
              createdAt: readString(item.createdAt),
            };
          }),
        });
      } catch (cause) {
        if (!active) return;
        setError(cause instanceof Error ? cause.message : "Unable to load AI analytics");
      }
    };
    void load();
    return () => { active = false; };
  }, [range, analyticsEmail]);

  const filteredUsers = useMemo(() => {
    const query = userSearch.trim().toLowerCase();
    if (!query) return users;
    return users.filter((user) => `${user.name} ${user.email}`.toLowerCase().includes(query));
  }, [users, userSearch]);

  const patchSettings = async (payload: Record<string, unknown>) => {
    setError("");
    setStatus("Saving…");
    try {
      const data = await postJson<AiSettings>("/api/settings/ai", payload, "PATCH");
      setSettings(data);
      setStatus("Saved");
    } catch (cause) {
      setStatus("");
      setError(cause instanceof Error ? cause.message : "Unable to save AI settings");
    }
  };

  const saveConnection = async () => {
    const payload: Record<string, unknown> = {};
    if (modelDraft.trim()) payload.model = modelDraft.trim();
    await patchSettings(payload);
    setModelDraft("");
  };

  const toggleUser = async (row: AiUserRow) => {
    setError("");
    try {
      const data = await postJson<{ email: string; enabled: boolean }>(
        "/api/settings/ai/users",
        { email: row.email, enabled: !row.enabled },
        "PATCH"
      );
      setUsers((current) => current.map((user) => (user.email === data.email ? { ...user, enabled: data.enabled } : user)));
      setStatus(`${data.enabled ? "Enabled" : "Disabled"} AI for ${data.email}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to update user access");
    }
  };

  return (
    <>
      <SectionHead
        title="AI knowledge base"
        sub="Sources, access, schedules and usage for the legal assistant."
        action={
          <div className="ai-head-actions">
            {status ? <span className="mut">{status}</span> : null}
            <Pill tone={settings?.active ? "ok" : "w"}>{settings?.active ? "AI live" : "AI off"}</Pill>
          </div>
        }
      />
      {error ? <div className="card ai-error">{error}</div> : null}

      <div className="ai-grid">
        <div className="card ai-card ai-card-wide">
          <div className="ai-card-head">
            <h3>AI access</h3>
            <Switch
              on={Boolean(settings?.enabled)}
              ariaLabel="Toggle AI assistant"
              onClick={() => { void patchSettings({ enabled: !settings?.enabled }); }}
            />
          </div>
          <div className="ai-row">
            <span>Assistant</span>
            <span>{settings?.enabled ? "On" : "Off"}</span>
          </div>
          <div className="ai-row">
            <span>API key</span>
            <span>{settings?.hasKey ? `Configured ${settings.keyPreview || ""}`.trim() : "Not configured"}</span>
          </div>
          <div className="ai-row">
            <span>API base URL</span>
            <span>{settings?.apiBase || "Not configured"}</span>
          </div>
          <div className="ai-row">
            <span>Effective status</span>
            <span>{settings?.active ? "Live" : "Blocked"}</span>
          </div>
          <label className="ai-field">
            <span>Model</span>
            <input className="ai-input" value={modelDraft || settings?.model || ""} placeholder="auto" onChange={(event) => setModelDraft(event.target.value)} />
          </label>
          <div className="ai-actions">
            <button className="btn p" type="button" onClick={() => { void saveConnection(); }}>Save model</button>
          </div>
        </div>

        <div className="card ai-card">
          <div className="ai-card-head">
            <h3>Schedule</h3>
            <Switch
              on={Boolean(settings?.schedule.enabled)}
              ariaLabel="Toggle AI schedule"
              onClick={() => { void patchSettings({ schedule: { enabled: !settings?.schedule.enabled } }); }}
            />
          </div>
          <p className="mut">Automatically turn AI off after a chosen time and back on in the morning.</p>
          <label className="ai-field">
            <span>Turn off at</span>
            <input className="ai-input" type="time" value={offAtDraft || settings?.schedule.offAt || "23:00"} onChange={(event) => setOffAtDraft(event.target.value)} />
          </label>
          <label className="ai-field">
            <span>Turn on at</span>
            <input className="ai-input" type="time" value={onAtDraft || settings?.schedule.onAt || "08:00"} onChange={(event) => setOnAtDraft(event.target.value)} />
          </label>
          <div className="ai-actions">
            <button
              className="btn p"
              type="button"
              onClick={() => {
                void patchSettings({
                  schedule: {
                    enabled: Boolean(settings?.schedule.enabled),
                    offAt: offAtDraft || settings?.schedule.offAt || "23:00",
                    onAt: onAtDraft || settings?.schedule.onAt || "08:00",
                  },
                });
              }}
            >
              Save schedule
            </button>
          </div>
        </div>

        <div className="card ai-card ai-card-wide">
          <div className="ai-card-head">
            <h3>User access</h3>
            <input className="ai-input ai-search" value={userSearch} placeholder="Search users" onChange={(event) => setUserSearch(event.target.value)} />
          </div>
          <div className="ai-table-wrap">
            <table className="tbl ai-tbl">
              <thead><tr><th>User</th><th>Role</th><th>AI</th></tr></thead>
              <tbody>
                {filteredUsers.length ? filteredUsers.map((user) => (
                  <tr key={user.email}>
                    <td><strong>{user.name || user.email}</strong><span className="mut">{user.email}</span></td>
                    <td>{user.role}</td>
                    <td>
                      <Switch on={user.enabled} ariaLabel={`Toggle AI for ${user.email}`} onClick={() => { void toggleUser(user); }} />
                    </td>
                  </tr>
                )) : <tr><td colSpan={3} className="mut">No users found.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card ai-card ai-card-wide">
          <div className="ai-card-head">
            <h3>AI analytics</h3>
            <div className="ai-actions">
              <select className="ai-input ai-select" value={analyticsEmail} onChange={(event) => setAnalyticsEmail(event.target.value)}>
                <option value="">Whole site</option>
                {users.map((user) => <option key={user.email} value={user.email}>{user.name || user.email}</option>)}
              </select>
              <select className="ai-input ai-select" value={range} onChange={(event) => setRange(event.target.value)}>
                <option value="today">Today</option>
                <option value="7d">7 days</option>
                <option value="30d">30 days</option>
                <option value="all">All time</option>
              </select>
            </div>
          </div>
          <div className="ai-stats">
            <div className="ai-stat"><span>Requests</span><strong>{formatNumber(analytics?.summary.requests || 0)}</strong></div>
            <div className="ai-stat"><span>Messages</span><strong>{formatNumber(analytics?.summary.messages || 0)}</strong></div>
            <div className="ai-stat"><span>Input tokens</span><strong>{formatNumber(analytics?.summary.inputTokens || 0)}</strong></div>
            <div className="ai-stat"><span>Output tokens</span><strong>{formatNumber(analytics?.summary.outputTokens || 0)}</strong></div>
            <div className="ai-stat"><span>Total tokens</span><strong>{formatNumber(analytics?.summary.totalTokens || 0)}</strong></div>
            <div className="ai-stat"><span>Users</span><strong>{formatNumber(analytics?.summary.users || 0)}</strong></div>
            <div className="ai-stat"><span>Failures</span><strong>{formatNumber(analytics?.summary.failures || 0)}</strong></div>
          </div>
          <div className="ai-table-wrap">
            <table className="tbl ai-tbl">
              <thead><tr><th>User</th><th>Requests</th><th>Messages</th><th>Input</th><th>Output</th><th>Total tokens</th><th>Last used</th></tr></thead>
              <tbody>
                {analytics?.byUser.length ? analytics.byUser.map((row) => (
                  <tr key={row.userKey}>
                    <td>{row.label || row.email || row.userKey}</td>
                    <td>{formatNumber(row.requests)}</td>
                    <td>{formatNumber(row.messages)}</td>
                    <td>{formatNumber(row.inputTokens)}</td>
                    <td>{formatNumber(row.outputTokens)}</td>
                    <td>{formatNumber(row.totalTokens)}</td>
                    <td>{formatDate(row.lastUsed)}</td>
                  </tr>
                )) : <tr><td colSpan={7} className="mut">No AI usage yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card ai-card ai-card-wide">
          <div className="ai-card-head"><h3>Recent AI activity</h3></div>
          <div className="ai-table-wrap">
            <table className="tbl ai-tbl">
              <thead><tr><th>Time</th><th>User</th><th>Surface</th><th>Model</th><th>Tokens</th><th>Status</th></tr></thead>
              <tbody>
                {analytics?.recent.length ? analytics.recent.map((row, index) => (
                  <tr key={`${row.createdAt}-${row.userKey}-${index}`}>
                    <td>{formatDate(row.createdAt)}</td>
                    <td>{row.label || row.email || row.userKey}</td>
                    <td>{row.surface}</td>
                    <td>{row.model || "—"}</td>
                    <td>{formatNumber(row.inputTokens)} / {formatNumber(row.outputTokens)} = {formatNumber(row.totalTokens)}</td>
                    <td>{row.success ? "Success" : row.error || "Failed"}</td>
                  </tr>
                )) : <tr><td colSpan={6} className="mut">No recent AI activity.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  );
}
