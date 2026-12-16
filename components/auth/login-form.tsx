"use client";

import { useEffect, useState, type FormEvent, type MouseEvent } from "react";
import Link from "next/link";
import { AuthShell } from "../common/auth-shell";
import { ArrowRightIcon, LockIcon } from "../common/icons";
import {
  ADMIN_EMAIL,
  getIntent,
  getSession,
  go,
  homeFor,
  signInWithPassword,
  startGoogleSignIn,
  storageDelete,
} from "../../lib/client";
import { GoogleButton } from "./google-button";

type LoginFormProps = {
  role?: string;
};

const QUOTES = [
  { text: "Welcome back. The journey continues.", author: "Smart Attorney" },
  { text: "Clear legal help, precisely matched.", author: "Smart Attorney" },
];

export function LoginForm({ role = "" }: LoginFormProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [signUpHref, setSignUpHref] = useState("/register");
  const isAdmin = email.trim().toLowerCase() === ADMIN_EMAIL;

  useEffect(() => {
    let active = true;
    getIntent().then((intent) => {
      if (active && intent.role && intent.role !== "admin") setSignUpHref(`/register?role=${encodeURIComponent(intent.role)}`);
    });
    return () => { active = false; };
  }, []);

  const clearRecovery = (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    storageDelete("email");
    storageDelete("role");
    storageDelete("resetEmail");
    go("/forgot-password");
  };

  const onGoogle = async () => {
    setError("");
    try {
      const saved = await getIntent();
      const chosenRole = saved.role || role || "client";
      await startGoogleSignIn(chosenRole, saved.from || "login", saved.dest || homeFor(chosenRole));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Google sign-in failed");
    }
  };

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const entered = email.trim().toLowerCase();
    if (!entered || !password) return;
    setError("");
    setBusy(true);
    try {
      await signInWithPassword(entered, password);
      const session = await getSession();
      const user = session.user;
      const destination = homeFor(user?.role);
      go(user?.mustSetup ? `/setup-password?dest=${encodeURIComponent(destination)}` : destination);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to sign in");
      setBusy(false);
    }
  };

  return (
    <AuthShell quotes={QUOTES} backHref="/" backLabel="Back to site" visual="login">
      <div className="form-wrap">
        <div className="card">
          <span className="eyebrow">Welcome back</span>
          <h1>Sign in to your account</h1>
          <p className="lead">Enter your email below to sign in</p>
          <form id="f" autoComplete="on" onSubmit={onSubmit}>
            <div className="fld">
              <input id="e" name="e" type="email" placeholder=" " required autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} />
              <label htmlFor="e">Email</label>
            </div>
            <div className="fld" id="pwf">
              <input id="p" name="p" type="password" placeholder=" " required autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} />
              <label htmlFor="p" id="pl">{isAdmin ? "Admin password" : "Password"}</label>
            </div>
            <div className="row">
              <span />
              <Link href="/forgot-password" onClick={clearRecovery}>Forgot password?</Link>
            </div>
            <p className="msg" id="login-err" style={{ display: error ? "block" : "none" }}>{error}</p>
            <button className="go" id="signin-btn" type="submit" disabled={busy}>
              <span>{busy ? "Signing in…" : isAdmin ? "Sign In as Admin" : "Sign In"}</span>
              <ArrowRightIcon />
            </button>
          </form>
          <div className="or"><span>Or continue with</span></div>
          <GoogleButton id="gbtn" onClick={onGoogle} />
          <div className="sw">Don&apos;t have an account? <Link href={signUpHref}>Sign up</Link></div>
          <p className="fine"><LockIcon width={14} height={14} />Encrypted &amp; confidential</p>
        </div>
      </div>
    </AuthShell>
  );
}
