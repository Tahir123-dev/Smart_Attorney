"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AuthShell } from "../common/auth-shell";
import { ShieldCheckIcon } from "../common/icons";
import { OtpInput } from "../common/otp-input";
import {
  ADMIN_EMAIL,
  fetchJson,
  getCsrfToken,
  saveIntent,
  storageGet,
} from "../../lib/client";
import { GoogleButton } from "./google-button";

type AuthenticatorFormProps = {
  role?: string;
};

type TotpResult = { ok?: boolean; message?: string };

type GoogleResult = { url?: string; error?: string };

const QUOTES = [{ text: "Your account, protected twice over.", author: "Smart Attorney" }];

const APP_NAMES = ["Google Authenticator", "Microsoft Authenticator", "Authy"];

export function AuthenticatorForm({ role: initialRole = "" }: AuthenticatorFormProps) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [message, setMessage] = useState("");
  const [bad, setBad] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [accountEmail, setAccountEmail] = useState("Google account");
  const [avatar, setAvatar] = useState("SA");

  const note = (text: string, isBad = false) => {
    setMessage(text);
    setBad(isBad);
  };

  const destination = (): string => {
    const saved = storageGet("googleDest");
    if (saved) return saved;
    const email = storageGet("email").toLowerCase();
    const role = initialRole || storageGet("role");
    if (email === ADMIN_EMAIL) return "/admin-panel";
    if (role === "lawyer" || role === "firm" || /lawyer|firm|attorney/.test(email)) return "/lawyer-dashboard";
    return "/client-dashboard";
  };

  const showMenu = () => {
    const email = storageGet("email", "Google account");
    setAccountEmail(email);
    setAvatar(email.split(" ").map((word) => word[0]).join("").slice(0, 2).toUpperCase() || "SA");
    setMenuOpen(true);
    note("Verified. Choose your Google account.");
  };

  const startGoogle = async () => {
    try {
      note("Opening Google…");
      const dest = destination();
      const role = storageGet("role") || (storageGet("email").toLowerCase() === ADMIN_EMAIL ? "admin" : "");
      await saveIntent({ role, from: storageGet("googleFrom", "login"), dest });
      const csrfToken = await getCsrfToken();
      const setup = `/setup-password?source=google&dest=${encodeURIComponent(dest)}&role=${encodeURIComponent(role)}`;
      const body = new URLSearchParams({ csrfToken, callbackUrl: setup, json: "true" });
      const response = await fetch("/api/auth/signin/google", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body,
        credentials: "same-origin",
      });
      const data: GoogleResult = await response.json().catch(() => ({}));
      if (data.url) {
        router.push(data.url);
        return;
      }
      if (response.redirected) {
        router.push(response.url);
        return;
      }
      if (response.ok) {
        router.push(setup);
        return;
      }
      note(data.error || "Google sign-in is not configured yet.", true);
    } catch (caught) {
      note(caught instanceof Error ? caught.message : "Request failed", true);
    }
  };

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (code.length < 6) {
      setInvalid(true);
      note("Enter all 6 digits.", true);
      return;
    }
    note("Verifying…");
    try {
      const data = await fetchJson<TotpResult>("/api/auth/totp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      if (!data.ok) throw new Error(data.message || "Invalid or expired code");
      showMenu();
    } catch (caught) {
      note(caught instanceof Error ? caught.message : "Invalid or expired code", true);
      setInvalid(true);
    }
  };

  return (
    <AuthShell quotes={QUOTES} backHref="/login" backLabel="Sign in" visual="authenticator">
      <div className="form-wrap">
        <div className="card">
          <div className="ico"><ShieldCheckIcon /></div>
          <span className="eyebrow">Two-step verification</span>
          <h1>Authenticator code</h1>
          <p className="lead">Open your authenticator app and enter the 6-digit code for Smart Attorney.</p>
          <div className="apps">
            {APP_NAMES.map((name) => <span key={name}>{name}</span>)}
          </div>
          <form id="f" style={{ marginTop: 18 }} onSubmit={onSubmit}>
            <OtpInput
              id="o"
              value={code}
              invalid={invalid}
              autoFocus
              onChange={(value) => { setCode(value); setInvalid(false); setMessage(""); }}
            />
            <p className="msg" id="m" style={{ display: message ? "block" : "none", color: bad ? "#ff8b8b" : "#b5b7c6" }}>{message}</p>
            <button className="go" type="submit">
              <span>Verify &amp; continue</span>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
            </button>
          </form>
          <div className={`gmenu${menuOpen ? " on" : ""}`} id="gmenu">
            <div className="gh">Choose a Google account</div>
            <button className="acct" id="acct" type="button" onClick={startGoogle}>
              <span className="av" id="av">{avatar}</span>
              <span><b id="acct-email">{accountEmail}</b><small>One-click sign in</small></span>
            </button>
            <GoogleButton id="gcontinue" onClick={startGoogle} />
            <div className="sw"><Link href="/login">Use another account</Link></div>
          </div>
          <div className="sw"><Link href="/login">Use a different account</Link></div>
          <p className="hint" style={{ textAlign: "center", marginTop: 12 }}>Codes refresh every 30 seconds.</p>
        </div>
      </div>
    </AuthShell>
  );
}
