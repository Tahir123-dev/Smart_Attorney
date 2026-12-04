"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AuthShell } from "../common/auth-shell";
import { ArrowRightIcon, LockIcon } from "../common/icons";
import { fetchJson, go, isRecord, readBoolean, readString, storageGet } from "../../lib/client";

type PendingFormProps = {
  type?: string;
  rejected?: string;
};

const TIMELINE = [
  { title: "Application submitted", detail: "We've received your details and documents." },
  { title: "Bar ID verification", detail: "Matching your licence with the bar council register." },
  { title: "Profile review", detail: "Our team checks your profile and practice areas." },
  { title: "Approved & listed", detail: "Your profile goes live in the marketplace." },
] as const;

export function PendingForm({ type: initialType = "lawyer", rejected: rejectedQuery = "" }: PendingFormProps) {
  const [type, setType] = useState(initialType || "lawyer");
  const [rejected, setRejected] = useState(rejectedQuery === "1");
  const [barId, setBarId] = useState("Not provided");

  const isFirm = type === "firm";
  const heading = rejected
    ? "Verification needs attention"
    : isFirm
      ? "Your firm is under review"
      : "Your profile is under review";
  const lead = rejected
    ? "Our team could not approve this profile yet. Update the details and contact support to continue."
    : isFirm
      ? "We're verifying your firm's registration and the lead partner's Bar ID. This usually takes 24–48 hours."
      : "We're checking your Bar ID against the bar council register. This usually takes 24–48 hours.";

  useEffect(() => {
    let active = true;
    fetchJson<unknown>("/api/auth/session").then((data) => {
      if (!active) return;
      const root = isRecord(data) ? data : {};
      const user = isRecord(root.user) ? root.user : null;
      if (!user) {
        go("/login");
        return;
      }
      if (readBoolean(user.mustSetup)) {
        go(`/setup-password?dest=pending&role=${encodeURIComponent(readString(user.role) || initialType)}`);
        return;
      }
      const role = readString(user.role) || initialType;
      const status = readString(user.approvalStatus, "approved");
      const profile = isRecord(user.profile) ? user.profile : {};
      const resolved = readString(profile.barid) || readString(profile.barId) || readString(profile.reg) || storageGet("barid") || "Not provided";
      setBarId(resolved.toUpperCase());
      setType(role);
      setRejected(status === "rejected" || rejectedQuery === "1");
      if ((role === "lawyer" || role === "firm") && status === "approved") go("/lawyer-dashboard");
    }).catch(() => undefined);
    return () => { active = false; };
  }, [initialType, rejectedQuery]);

  return (
    <AuthShell flow quotes={[]} backHref="/" backLabel="Back to site">
      <div className="form-wrap">
        <div className="card">
          <div className="pulse">
            <div className="ico">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="9" />
                <path d="M12 7v5l3 2" />
              </svg>
            </div>
          </div>
          <span className="eyebrow">Verification in progress</span>
          <h1 id="h">{heading}</h1>
          <p className="lead" id="ld">{lead}</p>
          <div className="idbox">
            <div><small>Bar ID</small><b id="bid">{barId}</b></div>
            <div><small>Status</small><span className="badge">{rejected ? "Rejected" : "Pending review"}</span></div>
          </div>
          <ul className="tl">
            {TIMELINE.map((item, index) => (
              <li key={item.title} className={index === 0 || (rejected && index === 1) ? "done" : index === 1 && !rejected ? "cur" : ""}>
                <i />
                <div><b>{item.title}</b><span>{item.detail}</span></div>
              </li>
            ))}
          </ul>
          <div className="acts">
            <Link className="ghost" href="/">Back to site</Link>
            <a className="go" href="mailto:support@smartattorney.example" style={{ marginTop: 0 }}>
              <span>Contact support</span>
              <ArrowRightIcon />
            </a>
          </div>
          <p className="fine"><LockIcon width={14} height={14} />Encrypted &amp; confidential</p>
        </div>
      </div>
    </AuthShell>
  );
}
