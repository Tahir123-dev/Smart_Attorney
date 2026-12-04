"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";

type SiteChromeProps = {
  children: React.ReactNode;
  mode?: "home" | "blog" | "post";
  className?: string;
  bare?: boolean;
};

const homeLinks = [
  { href: "/#market", label: "Find a Lawyer" },
  { href: "/#services", label: "Services" },
  { href: "/#guides", label: "Guides" },
  { href: "/#laws", label: "Laws" },
  { href: "/#dictionary", label: "Dictionary" },
  { href: "/#why", label: "Why Us" },
  { href: "/#pricing", label: "Pricing" },
  { href: "/#blog", label: "Blog" },
  { href: "/#inquiry", label: "Inquiry" },
  { href: "/#newsletter", label: "Newsletter" },
];

const PRICING_STORAGE_KEY = "orchid_pricing";

function subscribePricing(callback: () => void): () => void {
  window.addEventListener("storage", callback);
  return () => window.removeEventListener("storage", callback);
}

function readPricingHidden(): boolean {
  try {
    return window.localStorage.getItem(PRICING_STORAGE_KEY) === "off";
  } catch {
    return false;
  }
}

function getServerPricingHidden(): boolean {
  return false;
}

export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`logo${className ? ` ${className}` : ""}`}>
      <span className="lg" />
      SMART ATTORNEY
    </span>
  );
}

export function SiteChrome({ children, mode = "home", className = "", bare = false }: SiteChromeProps) {
  const pathname = usePathname();
  const [progress, setProgress] = useState(0);
  const [minNav, setMinNav] = useState(false);
  const pricingHidden = useSyncExternalStore(subscribePricing, readPricingHidden, getServerPricingHidden);
  const glowRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const update = () => {
      const y = window.scrollY;
      const height = document.documentElement.scrollHeight - window.innerHeight;
      setProgress(height > 0 ? Math.min(1, y / height) : 0);
      setMinNav(y > Math.max(120, window.innerHeight * 0.35));
    };
    const frame = () => window.requestAnimationFrame(update);
    window.addEventListener("scroll", frame, { passive: true });
    update();
    return () => window.removeEventListener("scroll", frame);
  }, []);

  useEffect(() => {
    if (mode === "home" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const word = document.querySelector<HTMLElement>(".page-blog .word");
    if (!word) return;
    const animation = word.animate(
      [{ backgroundPosition: "0px 0px" }, { backgroundPosition: "14px 14px" }],
      { duration: 2500, iterations: Infinity, easing: "linear" },
    );
    animation.pause();
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        if (entry.isIntersecting) animation.play();
        else animation.pause();
      },
      { threshold: 0.05 },
    );
    observer.observe(word);
    return () => {
      observer.disconnect();
      animation.cancel();
    };
  }, [mode]);

  useEffect(() => {
    const onPointerMove = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const card = target.closest(".card");
      if (!(card instanceof HTMLElement)) return;
      const rect = card.getBoundingClientRect();
      card.style.setProperty("--mx", `${event.clientX - rect.left}px`);
      card.style.setProperty("--my", `${event.clientY - rect.top}px`);
    };
    document.addEventListener("pointermove", onPointerMove);
    if (!window.matchMedia("(hover:hover) and (pointer:fine)").matches) {
      return () => document.removeEventListener("pointermove", onPointerMove);
    }
    const root = document.documentElement;
    const glow = glowRef.current;
    let mx = window.innerWidth / 2;
    let my = window.innerHeight / 2;
    let gx = mx;
    let gy = my;
    let frame = 0;
    const onMouseMove = (event: MouseEvent) => {
      mx = event.clientX;
      my = event.clientY;
      root.classList.add("cv");
      const target = event.target;
      root.classList.toggle(
        "ch",
        target instanceof Element &&
          Boolean(target.closest("a,button,.btn,.chip,.card,.slide,.dd-btn,.dd-list li,.tm,.bento div,.tog button,.go,.ncta,.narr,.nlogo,label,.ffl-shell")),
      );
    };
    const onLeave = () => root.classList.remove("cv");
    const onDown = (event: MouseEvent) => {
      const host = document.querySelector(".page-home");
      if (!host) return;
      const ripple = document.createElement("div");
      ripple.className = "cur-ripple";
      ripple.style.left = `${event.clientX}px`;
      ripple.style.top = `${event.clientY}px`;
      host.appendChild(ripple);
      window.setTimeout(() => ripple.remove(), 700);
    };
    const loop = () => {
      gx += (mx - gx) * 0.12;
      gy += (my - gy) * 0.12;
      if (glow) glow.style.transform = `translate3d(${gx}px,${gy}px,0)`;
      frame = window.requestAnimationFrame(loop);
    };
    frame = window.requestAnimationFrame(loop);
    window.addEventListener("mousemove", onMouseMove, { passive: true });
    document.addEventListener("mouseleave", onLeave);
    window.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("mouseleave", onLeave);
      window.removeEventListener("mousedown", onDown);
      window.cancelAnimationFrame(frame);
      root.classList.remove("cv", "ch");
    };
  }, []);

  const navLinks = homeLinks;

  return (
    <div className={className}>
      <div id="bar" style={{ transform: `scaleX(${progress})` }} aria-hidden="true" />
      <div ref={glowRef} className="cur-glow" aria-hidden="true" />
      {!bare && pathname === "/" && <nav id="nav">
          <div className={`np${minNav ? " min" : ""}`}>
            <Link href="/#top" className="nlogo" aria-label="Smart Attorney home">
              <span className="lg" />
            </Link>
            <ul>
              {navLinks.filter((link) => !pricingHidden || !link.href.endsWith("#pricing")).map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    aria-current={pathname === link.href || (!link.href.includes("#") && pathname.startsWith(link.href)) ? "page" : undefined}
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div className="nc">
            <Link href="/login" className="ncta">Sign in</Link>
            <Link href="/register?role=lawyer" className="ncta">Join as Lawyer</Link>
            <Link href="/register?role=lawyer" className="narr" aria-label="Join as lawyer">
              <svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
            </Link>
          </div>
      </nav>}
      {children}
      {!bare ? <footer id={mode === "post" ? "foot" : "footer"}>
        <div className="fc">
          <div>
            <Logo />
            <p style={{ color: "var(--mut)", fontSize: 14, maxWidth: 260, marginTop: 10 }}>Connecting clients with lawyers and law firms, guided by AI.</p>
          </div>
          <div>
            <h4>MARKETPLACE</h4>
            <Link href="/#market">Find a lawyer</Link>
            <Link href="/#services">Services</Link>
            <Link href="/#inquiry">Register as lawyer</Link>
            <Link href="/#inquiry">Register a firm</Link>
          </div>
          <div>
            <h4>LEARN</h4>
            <Link href="/#guides">Guides</Link>
            <Link href="/#laws">Laws</Link>
            <Link href="/#dictionary">Dictionary</Link>
            <Link href="/#blog">Blog</Link>
          </div>
          <div>
            <h4>COMPANY</h4>
            <Link href="/#pricing">Pricing</Link>
            <Link href="/#inquiry">Contact</Link>
            <Link href="/login">Sign in</Link>
            <Link href="/register">Sign up</Link>
            <Link href="/sitemap">Site map</Link>
            <Link href="#">Privacy</Link>
          </div>
        </div>
        <div className="word" aria-hidden="true">SMART ATTORNEY</div>
        <p className="legal">AI guidance is general information, not legal advice. © 2026 Smart Attorney.</p>
      </footer> : null}
    </div>
  );
}
