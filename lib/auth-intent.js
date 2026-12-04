import { cookies } from "next/headers"
import { isAdminEmail } from "./admin"

export const AUTH_INTENT_COOKIE = "sa_auth_intent"

const ROLES = new Set(["client", "user", "lawyer", "firm", "admin"])

export function normalizeRole(value) {
  const role = String(value || "").trim().toLowerCase()
  if (role === "client") return "user"
  return ROLES.has(role) ? role : ""
}

export function isProfessionalRole(role) {
  return role === "lawyer" || role === "firm"
}

const INTERNAL_PAGES = new Set([
  "admin-panel",
  "client-dashboard",
  "lawyer-dashboard",
  "onboarding-lawyer",
  "onboarding-firm",
  "pending",
  "login",
  "register",
  "otp",
  "setup-password",
])

function sanitizePage(value) {
  const raw = String(value || "").trim()
  if (!raw || raw.includes("\\") || raw.startsWith("//") || /[\u0000-\u001f]/.test(raw)) return ""

  const candidate = raw.startsWith("/") ? raw : `/${raw}`
  const queryIndex = candidate.indexOf("?")
  const path = queryIndex >= 0 ? candidate.slice(0, queryIndex) : candidate
  const query = queryIndex >= 0 ? candidate.slice(queryIndex) : ""
  const match = /^\/([A-Za-z0-9_-]+)(?:\.html)?$/.exec(path)
  if (match && INTERNAL_PAGES.has(match[1])) return `${path}${query}`.slice(0, 300)
  return ""
}

export function sanitizeIntent(value) {
  const input = value && typeof value === "object" ? value : {}
  const role = normalizeRole(input.role)
  const from = String(input.from || "").trim().toLowerCase()
  return {
    role,
    from: ["login", "register", "client", "lawyer", "firm", "dashboard"].includes(from) ? from : "",
    dest: sanitizePage(input.dest),
  }
}

export async function readAuthIntent() {
  try {
    const store = await cookies()
    const raw = store.get(AUTH_INTENT_COOKIE)?.value
    return sanitizeIntent(raw ? JSON.parse(decodeURIComponent(raw)) : {})
  } catch {
    return sanitizeIntent({})
  }
}

export function inferOnboardingComplete(user) {
  if (!user) return false
  if (isAdminEmail(user.email) || user.role === "admin" || !isProfessionalRole(user.role)) return true
  if (typeof user.onboardingComplete === "boolean") return user.onboardingComplete
  return !!user.profile && Object.keys(user.profile).length > 0
}

export function safeRedirectUrl(url, baseUrl) {
  try {
    const base = new URL(baseUrl)
    const resolved = new URL(String(url || ""), base)
    return resolved.origin === base.origin ? resolved.toString() : baseUrl
  } catch {
    return baseUrl
  }
}
