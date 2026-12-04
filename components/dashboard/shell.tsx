"use client";

import Link from "next/link";
import { useEffect, useMemo, type ReactNode } from "react";
import { Icon } from "./ui";

export type NavItem = { key: string; label: string; icon: string; badge?: number };

type Props = {
  pageClass: string;
  bodyClass: string;
  collapsed: boolean;
  onToggle: () => void;
  nav: NavItem[];
  active: string;
  onNavigate: (key: string) => void;
  subtitle?: string;
  userName: string;
  userRole: string;
  userInitials: string;
  onSignOut: () => void;
  children: ReactNode;
};


const outIcon = '<path d="M9 4H5v16h4M16 8l4 4-4 4M20 12H9"/>';

export function DashboardShell({
  pageClass, bodyClass, collapsed, onToggle, nav, active, onNavigate, subtitle, userName, userRole, userInitials, onSignOut, children,
}: Props) {
  useEffect(() => {
    const root = document.documentElement;
    document.body.classList.add(bodyClass);
    root.classList.add("hide-root-scrollbar");
    return () => {
      document.body.classList.remove(bodyClass);
      root.classList.remove("hide-root-scrollbar");
    };
  }, [bodyClass]);

  const cls = useMemo(() => `app${collapsed ? " sidebar-collapsed" : ""}`, [collapsed]);

  return (
    <div className={pageClass} style={{ minHeight: "100vh" }}>
      <div className={cls}>
        <aside id="side">
          <button className="brand" type="button" id="sidebar-toggle" aria-label="Toggle sidebar" aria-expanded={collapsed ? "false" : "true"} title={collapsed ? "Expand sidebar" : "Collapse sidebar"} onClick={onToggle}>
            <span className="mk"><i className="fl" /></span>
            <span>Smart Attorney</span>
          </button>
          {subtitle ? <p className="mut" style={{ padding: "0 14px 8px", fontSize: 12 }}>{subtitle}</p> : null}
          {nav.map((item) => (
            <Link key={item.key} className={`nv ${item.key === active ? "on" : ""}`} href={`#${item.key}`} onClick={(e) => { e.preventDefault(); onNavigate(item.key); }}>
              <Icon path={item.icon} />
              <span>{item.label}</span>
              {typeof item.badge === "number" ? <span className="bd" id={item.key === "verify" ? "vf-badge" : undefined} style={item.badge ? undefined : { display: "none" }}>{item.badge}</span> : null}
            </Link>
          ))}
          <Link className="nv" href="/login" data-signout onClick={(e) => { e.preventDefault(); void onSignOut(); }}><Icon path={outIcon} /><span>Sign out</span></Link>
          <div className="me">
            <span className="av" data-user-initials>{userInitials}</span>
            <div><span data-user-name>{userName}</span><small data-user-role>{userRole}</small></div>
          </div>
        </aside>
        <main id="view" className={active === "chat" || active === "messages" ? "chatmode" : ""}>{children}</main>
      </div>
    </div>
  );
}
