"use client";

import Link from "next/link";

function Pill({ href, children, top = false }: { href: string; children: React.ReactNode; top?: boolean }) {
  return <Link className={top ? "pill top" : "pill"} href={href}>{children}</Link>;
}

export function SitemapPage() {
  return (
    <div className="page-sitemap">
      <h1>Site map</h1>
      <p className="lead">Every page of Smart Attorney — click any box to open it.</p>
      <div className="home">
        <Pill top href="/">Home</Pill>
        <div className="stack">
          <Pill href="/#bar">Nav bar</Pill>
          <Pill href="/#top">Hero</Pill>
          <Pill href="/#market">Marketplace</Pill>
          <Pill href="/#guides">Legal guides hub</Pill>
          <Pill href="/#laws">Laws &amp; dictionary</Pill>
          <Pill href="/#pricing">Pricing</Pill>
          <Pill href="/#blog">Blog</Pill>
          <Pill href="/#inquiry">Inquiry</Pill>
          <Pill href="/#newsletter">Newsletter</Pill>
          <Pill href="/#footer">Footer</Pill>
        </div>
      </div>
      <div className="stem" />
      <div className="bar" />
      <div className="branches">
        <div className="br">
          <h2>Sign in &amp; sign up</h2>
          <ul className="kids">
            <li><Pill href="/login">Sign in</Pill></li>
            <li>
              <Pill href="/register">Create account</Pill>
              <ul>
                <li><Pill href="/otp">Verify email</Pill></li>
                <li><Pill href="/authenticator">Authenticator</Pill></li>
                <li><Pill href="/pending">Pending verification</Pill></li>
              </ul>
            </li>
          </ul>
        </div>
        <div className="br">
          <h2>Onboarding</h2>
          <ul className="kids">
            <li><Pill href="/onboarding-client">Client onboarding</Pill></li>
            <li><Pill href="/onboarding-lawyer">Lawyer onboarding</Pill></li>
            <li><Pill href="/onboarding-firm">Firm onboarding</Pill></li>
          </ul>
        </div>
        <div className="br">
          <h2>Dashboards</h2>
          <ul className="kids">
            <li><Pill href="/client-dashboard">Client portal</Pill></li>
            <li><Pill href="/lawyer-dashboard">Lawyer dashboard</Pill></li>
            <li><Pill href="/admin-panel">Admin panel</Pill></li>
          </ul>
        </div>
      </div>
    </div>
  );
}
