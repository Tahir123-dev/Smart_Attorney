"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { AuthShell } from "../common/auth-shell";
import { MailIcon } from "../common/icons";
import { OtpInput } from "../common/otp-input";
import {
  ADMIN_EMAIL,
  authCallback,
  fetchJson,
  getSession,
  go,
  readString,
  storageGet,
} from "../../lib/client";

type OtpFormProps = {
  flow?: string;
  role?: string;
  sent?: string;
};

const QUOTES = [{ text: "Almost there. Just one quick check.", author: "Smart Attorney" }];

const messageOf = (caught: unknown, fallback: string): string => caught instanceof Error && caught.message !== "Request failed" ? caught.message : fallback;

export function OtpForm({ flow = "", role: initialRole = "", sent = "" }: OtpFormProps) {
  const currentFlow = flow || "login";
  const [email, setEmail] = useState("");
  const [role, setRole] = useState(initialRole || "client");
  const [code, setCode] = useState("");
  const [message, setMessage] = useState("");
  const [bad, setBad] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const [seconds, setSeconds] = useState(30);
  const [hydrated, setHydrated] = useState(false);
  const nameRef = useRef("");

  const note = useCallback((text: string, isBad: boolean) => {
    setMessage(text);
    setBad(isBad);
  }, []);

  useEffect(() => {
    void Promise.resolve().then(() => {
      const storedEmail = currentFlow === "reset" ? storageGet("resetEmail") : storageGet("email");
      const storedRole = initialRole || storageGet("role", "client");
      nameRef.current = storageGet("pname");
      setEmail(storedEmail);
      setRole(storedRole);
      if (currentFlow === "reset" && (!storedEmail || storageGet("resetConfirmed") !== "1")) {
        note("Enter your account email first.", true);
      } else if (storedEmail) {
        note(sent === "1" || currentFlow === "reset" ? "Enter the code we sent." : "", false);
      } else {
        note("Missing email. Please start again.", true);
      }
      setHydrated(true);
    });
  }, [currentFlow, initialRole, sent, note]);

  const sendCode = useCallback(async (targetEmail: string, targetRole: string, name: string) => {
    if (!targetEmail) {
      note("Missing email. Please start again.", true);
      return;
    }
    note("Sending code...", false);
    try {
      await fetchJson("/api/auth/otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: targetEmail, flow: currentFlow, role: targetRole, name }),
      });
      note("Code sent. Check your inbox.", false);
    } catch (caught) {
      note(messageOf(caught, "Unable to send code"), true);
    }
  }, [currentFlow, note]);

  useEffect(() => {
    if (!hydrated) return;
    if (currentFlow === "reset" && (!email || storageGet("resetConfirmed") !== "1")) {
      const timer = window.setTimeout(() => go("/forgot-password"), 900);
      return () => window.clearTimeout(timer);
    }
    if (email && sent !== "1" && currentFlow !== "reset") {
      void sendCode(email, role, nameRef.current);
    }
  }, [currentFlow, email, role, sendCode, sent, hydrated]);

  useEffect(() => {
    if (seconds <= 0) return;
    const timer = window.setTimeout(() => setSeconds((current) => current - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [seconds]);

  const onResend = () => {
    setSeconds(30);
    void sendCode(email, role, nameRef.current);
  };

  const destination = async (): Promise<string> => {
    try {
      const session = await getSession();
      if (session.user?.role === "admin") return "/admin-panel";
    } catch {
      return "/client-dashboard";
    }
    const lower = email.toLowerCase();
    if (lower === ADMIN_EMAIL || /admin/.test(lower)) return "/admin-panel";
    if (/lawyer|firm|attorney/.test(lower) || role === "lawyer" || role === "firm") return "/lawyer-dashboard";
    return "/client-dashboard";
  };

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (code.length < 6) {
      setInvalid(true);
      note("Enter all 6 digits.", true);
      return;
    }
    note("Verifying…", false);
    try {
      await authCallback("otp", {
        email,
        code,
        name: readString(nameRef.current),
        role,
        flow: currentFlow,
        callbackUrl: "/",
      });
      note("Verified. Redirecting…", false);
      if (currentFlow === "reset") {
        go("/setup-password?flow=reset");
      } else if (currentFlow === "register") {
        const dest = role === "lawyer" || role === "firm" ? `/onboarding-${role}` : "/client-dashboard";
        go(`/setup-password?role=${encodeURIComponent(role)}&dest=${encodeURIComponent(dest)}`);
      } else {
        go(await destination());
      }
    } catch (caught) {
      note(messageOf(caught, "Invalid or expired code"), true);
    }
  };

  return (
    <AuthShell quotes={QUOTES} backHref="/register" backLabel="Back" visual="otp">
      <div className="form-wrap">
        <div className="card">
          <div className="ico"><MailIcon /></div>
          <span className="eyebrow">Verify your email</span>
          <h1>Enter the 6-digit code</h1>
          <p className="lead">We sent a code to <b id="em" style={{ color: "#fff" }} suppressHydrationWarning>{hydrated ? email || "your email" : "your email"}</b></p>
          <form id="f" onSubmit={onSubmit}>
            <OtpInput
              id="o"
              value={code}
              invalid={invalid}
              autoFocus
              onChange={(value) => { setCode(value); setInvalid(false); setMessage(""); }}
            />
            <p className="msg" id="m" style={{ display: message ? "block" : "none", color: bad ? "#ff8b8b" : "#b5b7c6" }}>{message}</p>
            <button className="go" type="submit">
              <span>Verify</span>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
            </button>
          </form>
          <div className="sw">
            Didn&apos;t get it?{" "}
            <button className="lnk" id="rs" type="button" disabled={!hydrated || seconds > 0} onClick={onResend}>
              {seconds > 0 ? <>Resend in <span id="t">{seconds}</span>s</> : "Resend code"}
            </button>
          </div>
          <p className="hint" style={{ textAlign: "center", marginTop: 12 }}>The code expires in 10 minutes.</p>
        </div>
      </div>
    </AuthShell>
  );
}
