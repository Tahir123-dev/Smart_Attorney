"use client";

import { useEffect, useMemo, useState } from "react";
import { fetchJson } from "./client";
import { readString } from "./types";
import { SectionHead } from "./ui";

type AuditLogEntry = {
  id: string;
  admin: string;
  adminEmail: string;
  action: string;
  target: string;
  details: string;
  time: string;
};

function formatLogTime(value: string): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const time = date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  if (day === start) return `Today ${time}`;
  if (day === start - 86400000) return `Yesterday ${time}`;
  return `${date.toLocaleDateString("en-GB", { day: "numeric", month: "short" })} ${time}`;
}

function csvCell(value: string): string {
  return `"${String(value).replace(/"/g, '""')}"`;
}

export function AuditView() {
  const [showAll, setShowAll] = useState(false);
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const run = async () => {
      try {
        const query = showAll ? "?all=true" : "?limit=100";
        const data = await fetchJson<{ logs?: Record<string, unknown>[] }>(`/api/audit${query}`, { cache: "no-store" });
        if (!active) return;
        setLogs(
          (Array.isArray(data.logs) ? data.logs : []).map((row): AuditLogEntry => ({
            id: readString(row.id),
            admin: readString(row.admin) || "Admin",
            adminEmail: readString(row.adminEmail),
            action: readString(row.action),
            target: readString(row.target),
            details: readString(row.details),
            time: readString(row.time),
          }))
        );
        setError("");
        setLoaded(true);
      } catch {
        if (!active) return;
        setError("Unable to load audit log");
        setLoaded(true);
      }
    };
    void run();
    const timer = window.setInterval(() => { void run(); }, 5000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [showAll]);

  const visible = useMemo(() => (showAll ? logs : logs.slice(0, 100)), [logs, showAll]);

  const exportCsv = () => {
    const header = ["Time", "Admin", "Action", "Target"];
    const rows = visible.map((row) => [formatLogTime(row.time), row.admin, row.action, row.target]);
    const csv = [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `audit-log-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <SectionHead
        title="Audit log"
        sub="Every admin action, for accountability."
        action={
          <div className="tc">
            <button className="btn" type="button" onClick={() => setShowAll((current) => !current)}>
              {showAll ? "Show latest 100" : "Show all logs"}
            </button>
            <button className="btn p" type="button" onClick={exportCsv} disabled={!visible.length}>Export</button>
          </div>
        }
      />
      <div className="card">
        <table className="tbl audit-tbl">
          <thead>
            <tr><th>Time</th><th>Admin</th><th>Action</th><th>Target</th></tr>
          </thead>
          <tbody>
            {error ? <tr><td colSpan={4} className="mut">{error}</td></tr> : null}
            {!error && !loaded ? <tr><td colSpan={4} className="mut">Loading audit log…</td></tr> : null}
            {!error && loaded && !visible.length ? <tr><td colSpan={4} className="mut">No audit events yet.</td></tr> : null}
            {!error ? visible.map((row) => (
              <tr key={row.id || `${row.time}-${row.action}-${row.target}`}>
                <td>{formatLogTime(row.time)}</td>
                <td>{row.admin}</td>
                <td>{row.action}</td>
                <td>{row.target || "—"}</td>
              </tr>
            )) : null}
          </tbody>
        </table>
      </div>
    </>
  );
}
