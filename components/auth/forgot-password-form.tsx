"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { AuthShell } from "../common/auth-shell";
import { ArrowRightIcon, LockIcon } from "../common/icons";
import { fetchJson, go, storageDelete, storageSet } from "../../lib/client";

type ForgotPasswordFormProps = {
  role?: string;
};

const QUOTES = [{ text: "Recover access, then get back to what matters.", author: "Smart Attorney" }];

export function ForgotPasswordForm({ role: initialRole = "" }: ForgotPasswordFormProps) {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [bad, setBad] = useState(false);

  const note = (text: string, isBad = false) => {
    setMessage(text);
    setBad(isBad);
  };

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const entered = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(entered)) {
      note("Enter a valid account email.", true);
      return;
    }
    storageDelete("email");
    storageDelete("role");
    storageDelete("pname");
    storageDelete("resetEmail");
    note("Checking your account…");
    try {
      await fetchJson("/api/auth/otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: entered, flow: "reset", role: initialRole || "client" }),
      });
      storageSet("resetEmail", entered);
      storageSet("resetConfirmed", "1");
      note("Code sent. Opening verification…");
      go("/otp?flow=reset&sent=1");
    } catch (caught) {
      note(caught instanceof Error ? caught.message : "Unable to send code", true);
    }
  };

  return (
    <AuthShell quotes={QUOTES} backHref="/login" backLabel="Back to sign in" visual="recover">
      <div className="form-wrap">
        <div className="card">
          <span className="eyebrow">Account recovery</span>
          <h1>Forgot your password?</h1>
          <p className="lead">Enter the email on your account. We’ll check it and send a verification code.</p>
          <form id="f" autoComplete="off" onSubmit={onSubmit}>
            <div className="fld">
              <input id="e" name="e" type="email" placeholder=" " required autoComplete="off" value={email} onChange={(event) => setEmail(event.target.value)} />
              <label htmlFor="e">Account email</label>
            </div>
            <p className="msg" id="m" style={{ display: message ? "block" : "none", color: bad ? "#ff8b8b" : "#b5b7c6" }}>{message}</p>
            <button className="go" id="send" type="submit">
              <span>Send verification code</span>
              <ArrowRightIcon />
            </button>
          </form>
          <div className="sw">Remembered it? <Link href="/login">Sign in</Link></div>
          <p className="fine"><LockIcon width={14} height={14} />Encrypted &amp; confidential</p>
        </div>
      </div>
    </AuthShell>
  );
}
