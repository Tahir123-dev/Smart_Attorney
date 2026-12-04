"use client";

import { useEffect, useState, type FormEvent } from "react";
import { AuthShell } from "../common/auth-shell";
import { ArrowRightIcon } from "../common/icons";
import { PasswordField } from "../common/password-field";
import {
  ADMIN_EMAIL,
  cleanDestination,
  getIntent,
  getSession,
  go,
  homeFor,
  isProfessionalRole,
  normalizeRole,
  readString,
  signOut,
  storageDelete,
  storageGet,
} from "../../lib/client";

type SetupPasswordFormProps = {
  role?: string;
  dest?: string;
  source?: string;
  flow?: string;
  force?: string;
};

type SetupResult = { user?: { role?: string } };

const QUOTES = [{ text: "Make it yours. Then get back to what matters.", author: "Smart Attorney" }];

export function SetupPasswordForm({ role: queryRole = "", dest: queryDest = "", source = "", flow = "", force = "" }: SetupPasswordFormProps) {
  const [name, setName] = useState("");
  const [role, setRole] = useState("client");
  const [dest, setDest] = useState("");
  const [message, setMessage] = useState("");
  const [bad, setBad] = useState(false);
  const isReset = flow === "reset";

  const note = (text: string, isBad = false) => {
    setMessage(text);
    setBad(isBad);
  };

  useEffect(() => {
    let active = true;
    Promise.all([getSession(), getIntent()]).then(([session, intent]) => {
      if (!active) return;
      const user = session.user;
      if (!user) {
        go("/login");
        return;
      }
      const finalRole = (readString(user.email).toLowerCase() === ADMIN_EMAIL || user.role === "admin")
        ? "admin"
        : normalizeRole(intent.role || queryRole || storageGet("role") || user.role);
      setRole(finalRole);

      const cleaned = cleanDestination(intent.dest || queryDest || storageGet("googleDest") || homeFor(user.role));
      const finalDest = cleaned ? `/${cleaned}` : homeFor(user.role);
      const target = isReset
        ? "/login"
        : isProfessionalRole(user.role) && user.onboardingComplete === false
          ? `/onboarding-${user.role}`
          : finalDest;

      if (!isReset && force !== "1" && user.mustSetup === false) {
        go(target);
        return;
      }
      setDest(isReset ? "/login" : target);
      setName(isReset ? readString(user.name) : source === "google" ? "" : readString(user.name) || storageGet("pname"));
    }).catch(() => go("/login"));
    return () => { active = false; };
  }, [force, isReset, queryDest, queryRole, source]);

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const enteredName = name.trim();
    const password = form.querySelector<HTMLInputElement>("#p")?.value || "";
    const confirm = form.querySelector<HTMLInputElement>("#pc")?.value || "";
    if (!isReset && !enteredName) {
      note("Enter your full name.", true);
      return;
    }
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      note("Use at least 8 characters with a letter and a number.", true);
      return;
    }
    if (password !== confirm) {
      note("Passwords do not match.", true);
      return;
    }
    note("Saving…");
    try {
      const response = await fetch("/api/account/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(isReset ? { mode: "reset", password } : { name: enteredName, password, role }),
        credentials: "same-origin",
      });
      const data: SetupResult & { error?: string } = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Unable to save details");
      note("Saved. Redirecting…");
      if (isReset) {
        storageDelete("resetEmail");
        storageDelete("resetConfirmed");
        await signOut();
        go("/login");
        return;
      }
      go(dest || homeFor(data.user?.role));
    } catch (caught) {
      note(caught instanceof Error ? caught.message : "Unable to save details", true);
    }
  };

  return (
    <AuthShell quotes={QUOTES} backHref="/login" backLabel="Sign in" visual="password">
      <div className="form-wrap">
        <div className="card">
          <span className="eyebrow">{isReset ? "Reset password" : "One last step"}</span>
          <h1>{isReset ? "Choose a new password" : "Complete your account"}</h1>
          <p className="lead">{isReset ? "Create a new password for your Smart Attorney account." : "Set the name we'll use everywhere and create a password for next time."}</p>
          <form id="f" autoComplete="on" onSubmit={onSubmit}>
            <div className="fld" hidden={isReset}>
              <input id="n" name="n" type="text" placeholder=" " required autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} />
              <label htmlFor="n">Full name</label>
            </div>
            <PasswordField id="p" name="p" label="Create password" showStrength required autoComplete="new-password" />
            <div className="fld">
              <input id="pc" name="pc" type="password" placeholder=" " required autoComplete="new-password" />
              <label htmlFor="pc">Confirm password</label>
            </div>
            <p className="msg" id="m" style={{ display: message ? "block" : "none", color: bad ? "#ff8b8b" : "#b5b7c6" }}>{message}</p>
            <input type="hidden" id="role" name="role" value={role} />
            <input type="hidden" id="dest" name="dest" value={dest} />
            <button className="go" type="submit">
              <span>{isReset ? "Save new password" : "Save & continue"}</span>
              <ArrowRightIcon />
            </button>
          </form>
        </div>
      </div>
    </AuthShell>
  );
}
