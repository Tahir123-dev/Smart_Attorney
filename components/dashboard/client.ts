const jsonHeaders = { "Content-Type": "application/json" };

export async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, credentials: "same-origin" });
  const text = await response.text();
  let data: unknown = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: text };
  }
  if (!response.ok) {
    const message =
      typeof data === "object" && data !== null && "error" in data && typeof (data as { error?: unknown }).error === "string"
        ? (data as { error: string }).error
        : `Request failed (${response.status})`;
    const error = new Error(message) as Error & { status?: number; data?: unknown };
    error.status = response.status;
    error.data = data;
    throw error;
  }
  return data as T;
}

export async function postJson<T>(url: string, body: unknown, method = "POST"): Promise<T> {
  return fetchJson<T>(url, { method, headers: jsonHeaders, body: JSON.stringify(body) });
}

export async function getSession<T>(): Promise<T> {
  return fetchJson<T>("/api/auth/session");
}

export async function signOut(redirect = "/login"): Promise<void> {
  try {
    const csrf = await fetchJson<{ csrfToken?: string }>("/api/auth/csrf");
    if (csrf.csrfToken) {
      await fetch("/api/auth/signout", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ csrfToken: csrf.csrfToken, callbackUrl: redirect, json: "true" }),
      });
    }
  } catch {}
  window.location.replace(redirect);
}
