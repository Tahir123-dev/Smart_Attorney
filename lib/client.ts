export const ADMIN_EMAIL = "smartattorneysite@gmail.com";

export type Role = "admin" | "lawyer" | "firm" | "user" | "client";

export type AuthIntent = {
  role?: string;
  from?: string;
  dest?: string;
};

export type SessionUser = {
  role?: string;
  email?: string;
  name?: string;
  mustSetup?: boolean;
  onboardingComplete?: boolean;
  profileImage?: string;
  image?: string;
};

export type Session = {
  user?: SessionUser | null;
};

type JsonRecord = Record<string, unknown>;

export function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function readString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

export function readBoolean(value: unknown, fallback = false): boolean {
  return typeof value === "boolean" ? value : fallback;
}

export function readArray<T = unknown>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

export function normalizeRole(role?: string | null): string {
  if (role === "client") return "user";
  return role || "user";
}

export function isProfessionalRole(role?: string | null): boolean {
  return role === "lawyer" || role === "firm";
}

export function homeFor(role?: string | null): string {
  if (role === "admin") return "/admin-panel";
  if (isProfessionalRole(role)) return "/lawyer-dashboard";
  return "/client-dashboard";
}

export function storageGet(key: string, fallback = ""): string {
  if (typeof window === "undefined") return fallback;
  try {
    return window.sessionStorage.getItem(key) || fallback;
  } catch {
    return fallback;
  }
}

export function storageSet(key: string, value: string): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(key, value);
  } catch {
    return;
  }
}

export function storageDelete(key: string): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    return;
  }
}

export function go(destination: string): void {
  if (typeof window === "undefined") return;
  document.body.style.transition = "opacity .35s";
  document.body.style.opacity = "0";
  window.setTimeout(() => window.location.assign(destination), 330);
}

export async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, credentials: "same-origin" });
  const data: unknown = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = isRecord(data) && typeof data.error === "string" ? data.error : "Request failed";
    throw new Error(message);
  }
  return data as T;
}

export async function getSession(): Promise<Session> {
  return fetchJson<Session>("/api/auth/session");
}

export async function getIntent(): Promise<AuthIntent> {
  try {
    const data = await fetchJson<JsonRecord>("/api/auth/intent");
    return isRecord(data.intent) ? (data.intent as AuthIntent) : {};
  } catch {
    return {};
  }
}

export async function saveIntent(intent: AuthIntent): Promise<void> {
  try {
    await fetchJson<JsonRecord>("/api/auth/intent", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(intent),
    });
  } catch {
    return;
  }
}

export async function getCsrfToken(): Promise<string> {
  const data = await fetchJson<JsonRecord>("/api/auth/csrf");
  return readString(data.csrfToken);
}

export async function authCallback(provider: string, params: Record<string, string>): Promise<JsonRecord> {
  const csrfToken = await getCsrfToken();
  const body = new URLSearchParams({ ...params, csrfToken, json: "true" });
  return fetchJson<JsonRecord>(`/api/auth/callback/${provider}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
}

export async function signInWithPassword(email: string, password: string): Promise<void> {
  const providers = email.trim().toLowerCase() === ADMIN_EMAIL ? ["admin-password", "password"] : ["password"];
  for (const provider of providers) {
    try {
      const result = await authCallback(provider, { email, password, callbackUrl: "/" });
      const url = readString(result.url);
      if (!url.includes("error=")) return;
    } catch {
      // Try the next provider, then fall through to the generic error.
    }
  }
  throw new Error("Incorrect email or password");
}

export async function startGoogleSignIn(role: string, from: string, dest: string): Promise<void> {
  await saveIntent({ role, from, dest });
  const csrfToken = await getCsrfToken();
  const callbackUrl = `/setup-password?source=google&dest=${encodeURIComponent(dest)}&role=${encodeURIComponent(role)}`;
  const response = await fetch("/api/auth/signin/google", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ csrfToken, callbackUrl, json: "true" }),
    credentials: "same-origin",
  });
  const data: unknown = await response.json().catch(() => ({}));
  const url = isRecord(data) ? readString(data.url) : "";
  if (url && !url.includes("error=")) {
    window.location.href = url;
    return;
  }
  throw new Error("Google sign-in is not available right now.");
}

export async function signOut(): Promise<void> {
  const csrfToken = await getCsrfToken();
  const body = new URLSearchParams({ csrfToken, callbackUrl: "/" });
  await fetchJson<JsonRecord>("/api/auth/signout", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  }).catch(() => ({}));
}

export function queryValue(params: Record<string, string | string[] | undefined>, key: string): string {
  const value = params[key];
  return Array.isArray(value) ? value[0] || "" : value || "";
}

export function cleanDestination(destination?: string): string {
  return String(destination || "").replace(/^\/+/, "");
}

