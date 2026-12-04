"use client";

import Link from "next/link";
import type { ReactNode } from "react";

function Pill({ href, children, top = false }: { href: string; children: ReactNode; top?: boolean }) {
  return <Link className={top ? "pill top" : "pill"} href={href}>{children}</Link>;
}

function Stack({ children }: { children: ReactNode }) {
  return <div className="stack">{children}</div>;
}

function Card({ children, home = false }: { children: ReactNode; home?: boolean }) {
  return <div className={home ? "card home" : "card"}>{children}</div>;
}

export function SitemapFullPage() {
  return (
    <div className="page-sitemap-full">
      <h1>Full site map</h1>
      <p className="lead">Every page of Smart Attorney, broken down section by section. Click any box to open it.</p>
      <div className="scroll">
        <div className="tree">
          <ul>
            <li>
              <Card home>
                <Pill top href="/">Home</Pill>
                <Stack>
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
                </Stack>
              </Card>
              <ul>
                <li>
                  <Card>
                    <Pill top href="/login">Sign in</Pill>
                    <Stack>
                      <Pill href="/login">Header &amp; back to site</Pill>
                      <Pill href="/login">Email &amp; password form</Pill>
                      <Pill href="/login">Forgot password</Pill>
                      <Pill href="/login">Continue with Google</Pill>
                      <Pill href="/login">Sign-up link</Pill>
                    </Stack>
                  </Card>
                  <ul>
                    <li>
                      <Card>
                        <Pill top href="/authenticator">Authenticator</Pill>
                        <Stack>
                          <Pill href="/authenticator">Header</Pill>
                          <Pill href="/authenticator">6-digit code entry</Pill>
                          <Pill href="/authenticator">Copy setup key</Pill>
                          <Pill href="/authenticator">Verify &amp; continue</Pill>
                          <Pill href="/authenticator">Use a different account</Pill>
                        </Stack>
                      </Card>
                      <ul>
                        <li>
                          <Card>
                            <Pill top href="/admin-panel">Admin panel</Pill>
                            <Stack>
                              <Pill href="/admin-panel">Dashboard</Pill>
                              <Pill href="/admin-panel">Users &amp; lawyers</Pill>
                              <Pill href="/admin-panel">Verifications</Pill>
                              <Pill href="/admin-panel">Payments &amp; disputes</Pill>
                              <Pill href="/admin-panel">AI knowledge base</Pill>
                              <Pill href="/admin-panel">Content manager</Pill>
                              <Pill href="/admin-panel">Pricing section toggle</Pill>
                              <Pill href="/admin-panel">Audit log</Pill>
                            </Stack>
                          </Card>
                        </li>
                      </ul>
                    </li>
                  </ul>
                </li>
                <li>
                  <Card>
                    <Pill top href="/register">Create account</Pill>
                    <Stack>
                      <Pill href="/register">Header</Pill>
                      <Pill href="/register">Choose how you&apos;ll use it</Pill>
                      <Pill href="/register">Sign-up form</Pill>
                      <Pill href="/register">Continue with Google</Pill>
                      <Pill href="/register">Sign-in link</Pill>
                    </Stack>
                  </Card>
                  <ul>
                    <li>
                      <Card>
                        <Pill top href="/otp">Verify email</Pill>
                        <Stack>
                          <Pill href="/otp">Header</Pill>
                          <Pill href="/otp">6-digit code entry</Pill>
                          <Pill href="/otp">Verify</Pill>
                          <Pill href="/otp">Resend code</Pill>
                        </Stack>
                      </Card>
                      <ul>
                        <li>
                          <Card>
                            <Pill top href="/onboarding-client">Client onboarding</Pill>
                            <Stack>
                              <Pill href="/onboarding-client">About you</Pill>
                              <Pill href="/onboarding-client">Your legal matter</Pill>
                              <Pill href="/onboarding-client">Preferences</Pill>
                            </Stack>
                          </Card>
                          <ul>
                            <li>
                              <Card>
                                <Pill top href="/client-dashboard">Client portal</Pill>
                                <Stack>
                                  <Pill href="/client-dashboard">Dashboard</Pill>
                                  <Pill href="/client-dashboard">AI chat</Pill>
                                  <Pill href="/client-dashboard">Find a lawyer</Pill>
                                  <Pill href="/client-dashboard">Appointments</Pill>
                                  <Pill href="/client-dashboard">Cases &amp; documents</Pill>
                                  <Pill href="/client-dashboard">Messages</Pill>
                                  <Pill href="/client-dashboard">Payments &amp; reviews</Pill>
                                </Stack>
                              </Card>
                            </li>
                          </ul>
                        </li>
                        <li>
                          <Card>
                            <Pill top href="/onboarding-lawyer">Lawyer onboarding</Pill>
                            <Stack>
                              <Pill href="/onboarding-lawyer">Your profile</Pill>
                              <Pill href="/onboarding-lawyer">Bar credentials</Pill>
                              <Pill href="/onboarding-lawyer">Practice &amp; fees</Pill>
                            </Stack>
                          </Card>
                          <ul>
                            <li>
                              <Card>
                                <Pill top href="/pending">Pending verification</Pill>
                                <Stack>
                                  <Pill href="/pending">Under-review notice</Pill>
                                  <Pill href="/pending">Back to site</Pill>
                                  <Pill href="/pending">Contact support</Pill>
                                </Stack>
                              </Card>
                              <ul>
                                <li>
                                  <Card>
                                    <Pill top href="/lawyer-dashboard">Lawyer dashboard</Pill>
                                    <Stack>
                                      <Pill href="/lawyer-dashboard">Dashboard</Pill>
                                      <Pill href="/lawyer-dashboard">Profile &amp; availability</Pill>
                                      <Pill href="/lawyer-dashboard">Inquiries &amp; quotes</Pill>
                                      <Pill href="/lawyer-dashboard">Case diary</Pill>
                                      <Pill href="/lawyer-dashboard">Engagement letters</Pill>
                                      <Pill href="/lawyer-dashboard">Earnings</Pill>
                                      <Pill href="/lawyer-dashboard">Firm team tools</Pill>
                                    </Stack>
                                  </Card>
                                </li>
                              </ul>
                            </li>
                          </ul>
                        </li>
                        <li>
                          <Card>
                            <Pill top href="/onboarding-firm">Firm onboarding</Pill>
                            <Stack>
                              <Pill href="/onboarding-firm">Firm details</Pill>
                              <Pill href="/onboarding-firm">Contact &amp; address</Pill>
                              <Pill href="/onboarding-firm">Lead partner &amp; credentials</Pill>
                            </Stack>
                          </Card>
                        </li>
                      </ul>
                    </li>
                  </ul>
                </li>
              </ul>
            </li>
          </ul>
        </div>
      </div>
      <p className="note">Firm onboarding also continues to Pending verification, and both lawyer and firm accounts reach their dashboard after approval.</p>
    </div>
  );
}
