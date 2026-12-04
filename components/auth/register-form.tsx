"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { AuthShell } from "../common/auth-shell";
import { ArrowRightIcon, LockIcon } from "../common/icons";
import { go, saveIntent, storageSet } from "../../lib/client";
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

  const onGoogle = async () => {
    const entered = email.trim().toLowerCase() || "you@gmail.com";
    const dest = role === "lawyer" || role === "firm" ? "/lawyer-dashboard" : "/client-dashboard";
    storageSet("email", entered);
    storageSet("role", role);
    storageSet("pname", name.trim());
    storageSet("googleFrom", "register");
    storageSet("googleDest", dest);
    await saveIntent({ role, from: "register", dest });
    go("/authenticator");
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    storageSet("role", role);
    storageSet("email", email);
    storageSet("pname", name);
    go(`/otp?flow=register&role=${encodeURIComponent(role)}`);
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
            <p className="hint">We&rsquo;ll verify your email with a 6-digit code, then you&rsquo;ll set your password.</p>
            <label className="chk">
              <input type="checkbox" required />
              <span>I agree to the Terms &amp; Privacy Policy. I understand AI guidance is not legal advice.</span>
            </label>
            <button className="go" type="submit">
              <span>Create account</span>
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
