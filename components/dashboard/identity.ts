"use client";

import { useCallback, useEffect, useState } from "react";
import { fetchJson, signOut } from "./client";
import type { SessionResponse, SessionUser } from "./types";
import { displayRole, firstName, initials, normalizeRole } from "./types";

export const ADMIN_EMAIL = "smartattorneysite@gmail.com";

export function useDashboardIdentity(expected: "client" | "lawyer" | "admin") {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let mounted = true;
    fetchJson<SessionResponse>("/api/auth/session")
      .then((session) => {
        if (!mounted) return;
        const u = session.user;
        if (!u) { window.location.replace("/login"); return; }
        const role = normalizeRole(u.role);
        const email = String(u.email || "").toLowerCase();
        const path = window.location.pathname.split("/").pop() || "";
        if (u.mustSetup) { window.location.replace(`/setup-password?dest=${encodeURIComponent(path || "")}&role=${encodeURIComponent(role)}`); return; }
        if (expected === "admin") {
          if (role !== "admin" && email !== ADMIN_EMAIL) { window.location.replace("/login"); return; }
        } else if (expected === "client") {
          if (role === "admin" || email === ADMIN_EMAIL) { window.location.replace("/admin-panel"); return; }
          if (role === "lawyer" || role === "firm") { window.location.replace("/lawyer-dashboard"); return; }
        } else if (expected === "lawyer") {
          if (role === "admin" || email === ADMIN_EMAIL) { window.location.replace("/admin-panel"); return; }
          if (role !== "lawyer" && role !== "firm") { window.location.replace("/client-dashboard"); return; }
          const status = String(u.approvalStatus || "approved");
          if (u.onboardingComplete === false) { window.location.replace(`/onboarding-${role === "firm" ? "firm" : "lawyer"}`); return; }
          if (status !== "approved") { window.location.replace(`/pending?type=${encodeURIComponent(role)}${status === "rejected" ? "&rejected=1" : ""}`); return; }
        }
        setUser(u);
        setReady(true);
      })
      .catch(() => { if (mounted) window.location.replace("/login"); });
    return () => { mounted = false; };
  }, [expected]);

  const doSignOut = useCallback(async () => {
    const role = normalizeRole(user?.role);
    const dest = role === "admin" ? "admin-panel" : role === "lawyer" || role === "firm" ? "lawyer-dashboard" : "client-dashboard";
    try {
      await fetch("/api/auth/intent", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ role, from: "dashboard", dest }), credentials: "same-origin" });
    } catch {}
    await signOut("/login");
  }, [user]);

  return {
    user,
    ready,
    setUser,
    signOut: doSignOut,
    first: firstName(user?.name, user?.email),
    name: String(user?.name || user?.email || "Your account"),
    initials: initials(user?.name, user?.email),
    roleLabel: displayRole(normalizeRole(user?.role)),
  };
}

export function useSidebar() {
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      try { setCollapsed(localStorage.getItem("sa_sidebar_collapsed") === "1"); } catch {}
    });
    return () => { active = false; };
  }, []);
  const toggle = useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev;
      try { localStorage.setItem("sa_sidebar_collapsed", next ? "1" : "0"); } catch {}
      return next;
    });
  }, []);
  return { collapsed, toggle };
}
