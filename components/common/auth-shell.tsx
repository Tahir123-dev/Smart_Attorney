"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeftIcon } from "./icons";

type Quote = { text: string; author: string };
type AuthVisualKind = "login" | "register" | "otp" | "recover" | "authenticator" | "password";

type AuthShellProps = {
  children: React.ReactNode;
  backHref?: string;
  backLabel?: string;
  quotes: Quote[];
  flow?: boolean;
  visual?: AuthVisualKind;
};

function AuthVisual({ visual }: { visual: AuthVisualKind }) {
  if (visual === "login" || visual === "register") {
    return <div className="img" />;
  }

  if (visual === "otp") {
    return (
      <svg viewBox="0 0 600 600" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <radialGradient id="otpG" cx="0" cy="0" r="1" gradientTransform="translate(300 280) rotate(90) scale(250)" gradientUnits="userSpaceOnUse">
            <stop stopColor="#5a7bff" stopOpacity=".3" />
            <stop offset="1" stopColor="#5a7bff" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="otpL" x1="150" y1="170" x2="450" y2="410" gradientUnits="userSpaceOnUse">
            <stop stopColor="#e8ebf4" />
            <stop offset="1" stopColor="#8b8cff" />
          </linearGradient>
        </defs>
        <circle cx="300" cy="280" r="245" fill="url(#otpG)" />
        <rect x="130" y="160" width="340" height="230" rx="32" fill="#0d1020" stroke="url(#otpL)" strokeWidth="2" />
        <path d="M130 205L300 310L470 205" stroke="#8b8cff" strokeWidth="2" strokeOpacity=".7" />
        <path d="M145 380L240 300M455 380L360 300" stroke="#5a7bff" strokeWidth="2" strokeOpacity=".45" />
        <g stroke="#c9d0ff" strokeWidth="2" strokeOpacity=".8">
          {[0, 1, 2, 3, 4, 5].map((slot) => (
            <rect key={slot} x={154 + slot * 52} y="260" width="40" height="56" rx="12" fill="#11152a" />
          ))}
        </g>
        <path d="M300 430v64M270 464l30 30 30-30" stroke="#e8ebf4" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="300" cy="430" r="10" fill="#8b8cff" />
      </svg>
    );
  }

  if (visual === "recover") {
    return (
      <svg viewBox="0 0 600 600" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <radialGradient id="recG" cx="0" cy="0" r="1" gradientTransform="translate(300 290) rotate(90) scale(250)" gradientUnits="userSpaceOnUse">
            <stop stopColor="#8b8cff" stopOpacity=".28" />
            <stop offset="1" stopColor="#8b8cff" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="recL" x1="170" y1="160" x2="430" y2="430" gradientUnits="userSpaceOnUse">
            <stop stopColor="#e8ebf4" />
            <stop offset="1" stopColor="#5a7bff" />
          </linearGradient>
        </defs>
        <circle cx="300" cy="290" r="245" fill="url(#recG)" />
        <path d="M160 200h280a26 26 0 0126 26v160a26 26 0 01-26 26H160a26 26 0 01-26-26V226a26 26 0 0126-26Z" fill="#0d1020" stroke="url(#recL)" strokeWidth="2" />
        <path d="M140 226L300 326L460 226" stroke="#8b8cff" strokeWidth="2" strokeOpacity=".7" />
        <path d="M300 150v74M270 194l30 30 30-30" stroke="#e8ebf4" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M300 412v58M270 440l30 30 30-30" stroke="#e8ebf4" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="300" cy="412" r="10" fill="#8b8cff" />
      </svg>
    );
  }

  if (visual === "authenticator") {
    return (
      <svg viewBox="0 0 600 600" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <radialGradient id="authG" cx="0" cy="0" r="1" gradientTransform="translate(300 290) rotate(90) scale(250)" gradientUnits="userSpaceOnUse">
            <stop stopColor="#8b8cff" stopOpacity=".3" />
            <stop offset="1" stopColor="#8b8cff" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="authL" x1="190" y1="120" x2="410" y2="480" gradientUnits="userSpaceOnUse">
            <stop stopColor="#e8ebf4" />
            <stop offset="1" stopColor="#8b8cff" />
          </linearGradient>
        </defs>
        <circle cx="300" cy="290" r="245" fill="url(#authG)" />
        <rect x="198" y="100" width="204" height="400" rx="42" fill="#0d1020" stroke="url(#authL)" strokeWidth="2" />
        <path d="M268 126h64" stroke="#8b8cff" strokeWidth="4" strokeLinecap="round" />
        <path d="M300 190l82 30v76c0 68-40 114-82 136-42-22-82-68-82-136v-76l82-30Z" fill="#151a34" stroke="#c9d0ff" strokeWidth="2" />
        <path d="M264 298l24 24 50-52" stroke="#e8ebf4" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
        <g stroke="#8b8cff" strokeWidth="1.6" strokeOpacity=".65">
          <path d="M238 438h124M252 460h96" />
        </g>
        <circle cx="300" cy="380" r="122" stroke="#8b8cff" strokeOpacity=".15" strokeWidth="1.5" strokeDasharray="4 10" />
      </svg>
    );
  }

  if (visual === "password") {
    return (
      <svg viewBox="0 0 600 600" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <radialGradient id="passG" cx="0" cy="0" r="1" gradientTransform="translate(300 290) rotate(90) scale(250)" gradientUnits="userSpaceOnUse">
            <stop stopColor="#8b8cff" stopOpacity=".28" />
            <stop offset="1" stopColor="#8b8cff" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="passL" x1="180" y1="180" x2="420" y2="420" gradientUnits="userSpaceOnUse">
            <stop stopColor="#e8ebf4" />
            <stop offset="1" stopColor="#5a7bff" />
          </linearGradient>
        </defs>
        <circle cx="300" cy="290" r="245" fill="url(#passG)" />
        <rect x="180" y="250" width="240" height="190" rx="34" fill="#0d1020" stroke="url(#passL)" strokeWidth="2" />
        <path d="M228 250v-42a72 72 0 01144 0v42" stroke="#c9d0ff" strokeWidth="8" strokeLinecap="round" />
        <circle cx="300" cy="330" r="24" fill="#151a34" stroke="#8b8cff" strokeWidth="2.5" />
        <path d="M300 348v42" stroke="#8b8cff" strokeWidth="6" strokeLinecap="round" />
        <path d="M392 210l44-44M410 194l24 24M416 180l22-22" stroke="#e8ebf4" strokeWidth="4" strokeLinecap="round" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 600 600" fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <radialGradient id="loginG" cx="0" cy="0" r="1" gradientTransform="translate(300 290) rotate(90) scale(250)" gradientUnits="userSpaceOnUse">
          <stop stopColor="#8b8cff" stopOpacity=".32" />
          <stop offset="1" stopColor="#8b8cff" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="loginL" x1="180" y1="160" x2="420" y2="420" gradientUnits="userSpaceOnUse">
          <stop stopColor="#e8ebf4" />
          <stop offset="1" stopColor="#8b8cff" />
        </linearGradient>
      </defs>
      <circle cx="300" cy="290" r="245" fill="url(#loginG)" />
      <circle cx="300" cy="250" r="125" stroke="url(#loginL)" strokeWidth="2" strokeOpacity=".5" />
      <path d="M300 125v250M190 190h220M235 375l-35 70h200l-35-70" stroke="#8b8cff" strokeWidth="2" strokeOpacity=".45" />
      <path d="M250 190l-28 60h156l-28-60M300 190v185" stroke="#c9d0ff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M225 445h150" stroke="#e8ebf4" strokeWidth="3" strokeLinecap="round" />
      <rect x="274" y="224" width="52" height="86" rx="26" fill="#151a34" stroke="#8b8cff" strokeWidth="2.5" />
      <circle cx="300" cy="218" r="27" fill="#151a34" stroke="#8b8cff" strokeWidth="2.5" />
      <circle cx="300" cy="218" r="7" fill="#e8ebf4" />
      <path d="M300 268v24" stroke="#e8ebf4" strokeWidth="5" strokeLinecap="round" />
    </svg>
  );
}

export function AuthShell({ children, backHref = "/", backLabel = "Back to site", quotes, flow = false, visual = "login" }: AuthShellProps) {
  const [index, setIndex] = useState(0);
  const [text, setText] = useState("");
  const [deleting, setDeleting] = useState(false);
  const quote = quotes[index] || quotes[0];

  useEffect(() => {
    const full = quote?.text || "";
    if (deleting) {
      const timer = window.setTimeout(() => {
        if (text.length > 0) {
          setText(full.slice(0, text.length - 1));
        } else {
          setDeleting(false);
          setIndex((current) => (current + 1) % quotes.length);
        }
      }, 22);
      return () => window.clearTimeout(timer);
    }
    const timer = window.setTimeout(() => {
      if (text.length < full.length) {
        setText(full.slice(0, text.length + 1));
      } else if (quotes.length > 1) {
        window.setTimeout(() => setDeleting(true), 2400);
      }
    }, text.length < full.length ? 45 : 30);
    return () => window.clearTimeout(timer);
  }, [text, deleting, quote, quotes]);

  if (flow) {
    return (
      <div className="page-auth">
        <div className="flow">
          <div className="orb" style={{ width: 340, height: 340, left: -100, top: "10%" }} />
          <div className="orb" style={{ width: 260, height: 260, right: -60, bottom: "10%", background: "#5a7bff" }} />
          <div className="top">
            <Link className="np" href="/" aria-label="Smart Attorney home">
              <div className="nlogo"><i className="lg" /></div>
              <span>SMART ATTORNEY</span>
            </Link>
            <Link className="back" href={backHref}>
              <ArrowLeftIcon />
              {backLabel}
            </Link>
          </div>
          {children}
        </div>
      </div>
    );
  }

  return (
    <div className="page-auth">
      <div className="wrap">
        <div className="pane">
          <div className="orb" style={{ width: 300, height: 300, left: -80, top: "20%" }} />
          <div className="top">
            <Link className="np" href="/" aria-label="Smart Attorney home">
              <div className="nlogo"><i className="lg" /></div>
              <span>SMART ATTORNEY</span>
            </Link>
            <Link className="back" href={backHref}>
              <ArrowLeftIcon />
              {backLabel}
            </Link>
          </div>
          {children}
        </div>
        <div className="vis" data-visual={visual} aria-hidden="true">
          <div className="art"><AuthVisual visual={visual} /></div>
          <div className="orb o1" />
          <div className="orb o2" />
          <div className="quote">
            <p><span id="tw">{text}</span><span className="caret">|</span></p>
            <cite id="au">{quote?.author || "Smart Attorney"}</cite>
          </div>
        </div>
      </div>
    </div>
  );
}
