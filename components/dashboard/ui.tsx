"use client";

import type { ReactNode } from "react";

export function Icon({ path }: { path: string }) {
  return <svg viewBox="0 0 24 24" dangerouslySetInnerHTML={{ __html: path }} />;
}

export function Card({ className = "", children }: { className?: string; children: ReactNode }) {
  return <div className={`card ${className}`.trim()}>{children}</div>;
}

export function EmptyState({ title, text }: { title: string; text: string }) {
  return (
    <div className="card empty">
      <p style={{ font: "22px var(--f2)", color: "var(--tx)" }}>{title}</p>
      <p>{text}</p>
    </div>
  );
}

export function SectionHead({ title, sub, action }: { title: ReactNode; sub: ReactNode; action?: ReactNode }) {
  return (
    <div className="top">
      <div>
        <h1>{title}</h1>
        <p className="sub">{sub}</p>
      </div>
      {action}
    </div>
  );
}

export function Pill({ children, tone = "" }: { children: ReactNode; tone?: "ok" | "w" | "" }) {
  return <span className={`pill ${tone}`.trim()}>{children}</span>;
}

export function Switch({ on, onClick, ariaLabel, className = "" }: { on: boolean; onClick: () => void; ariaLabel: string; className?: string }) {
  return (
    <span
      className={`sw ${on ? "on" : ""} ${className}`.trim()}
      role="switch"
      tabIndex={0}
      aria-checked={on ? "true" : "false"}
      aria-label={ariaLabel}
      onClick={onClick}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onClick(); } }}
    >
      <i />
    </span>
  );
}
