"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { AuthShell } from "../common/auth-shell";
import { ArrowRightIcon, LockIcon } from "../common/icons";
import { fetchJson, go, homeFor, signInWithPassword, startGoogleSignIn } from "../../lib/client";
import { GoogleButton } from "./google-button";
import { RoleSelector } from "./role-selector";

type RegisterFormProps = {
  role?: string;
};

const QUOTES = [
  { text: "Create an account. A new chapter awaits.", author: "Smart Attorney" },
  { text: "Three roles. One trusted marketplace.", author: "Smart Attorney" },
];

export function RegisterForm({ role: initialRole = "" }: RegisterFormProps) {
  const [role, setRole] = useState(initialRole || "client");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const professional = role === "lawyer" || role === "firm";

  const onGoogle = async () => {
    setError("");
    try {
      await startGoogleSignIn(role, "register", homeFor(role));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Google sign-in failed");
    }
  };

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    const entered = email.trim().toLowerCase();
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      setError("Use at least 8 characters with a letter and a number.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      await fetchJson("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), email: entered, password, role }),
      });
      await signInWithPassword(entered, password);
      // Lawyers/firms are routed to their profile form and then the pending-approval page by the dashboard guard.
      go(homeFor(role));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to create account");
      setBusy(false);
    }
  };

  return (
    <AuthShell quotes={QUOTES} backHref="/" backLabel="Back to home" visual="register">
      <div className="form-wrap">
        <div className="card">
          <span className="eyebrow">Get started</span>
          <h1>Create an account</h1>
          <p className="lead">Choose how you&apos;ll use Smart Attorney</p>
          <form id="f" autoComplete="on" onSubmit={onSubmit}>
            <RoleSelector value={role} onChange={setRole} />
            <div className="fld">
              <input id="n" name="n" type="text" placeholder=" " required autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} />
              <label htmlFor="n">Full name</label>
            </div>
            <div className="fld">
              <input id="e" name="e" type="email" placeholder=" " required autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} />
              <label htmlFor="e">Email</label>
            </div>
            <div className="fld">
              <input id="p" name="p" type="password" placeholder=" " required minLength={8} autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} />
              <label htmlFor="p">Password</label>
            </div>
            <div className="fld">
              <input id="p2" name="p2" type="password" placeholder=" " required minLength={8} autoComplete="new-password" value={confirm} onChange={(event) => setConfirm(event.target.value)} />
              <label htmlFor="p2">Confirm password</label>
            </div>
            <p className="hint">
              {professional
                ? "At least 8 characters with a letter and a number. Your account will be sent to our admins for verification."
                : "At least 8 characters with a letter and a number."}
            </p>
            <label className="chk">
              <input type="checkbox" required />
              <span>I agree to the Terms &amp; Privacy Policy. I understand AI guidance is not legal advice.</span>
            </label>
            <p className="msg" style={{ display: error ? "block" : "none" }}>{error}</p>
            <button className="go" type="submit" disabled={busy}>
              <span>{busy ? "Creating account…" : "Create account"}</span>
              <ArrowRightIcon />
            </button>
          </form>
          <div className="or"><span>Or continue with</span></div>
          <GoogleButton id="gbtn" onClick={onGoogle} />
          <div className="sw">Already have an account? <Link href="/login">Sign in</Link></div>
          <p className="fine"><LockIcon width={14} height={14} />Encrypted &amp; confidential</p>
        </div>
      </div>
    </AuthShell>
  );
}
