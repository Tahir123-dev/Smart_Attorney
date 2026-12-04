import { cookies } from "next/headers"
import {
  getTotpSecret,
  isTotpCookieValid,
  totpCookieValue,
  TOTP_COOKIE,
  verifyTotpCode,
} from "../../../../lib/totp"

const attempts = new Map()

function clientKey(request) {
  const forwarded = request.headers.get("x-forwarded-for")
  const real = request.headers.get("x-real-ip")
  return String(forwarded ? forwarded.split(",")[0] : real || "local").trim()
}

export async function GET() {
  const secret = getTotpSecret()
  const store = await cookies()
  return Response.json({
    ok: isTotpCookieValid(secret, store.get(TOTP_COOKIE)?.value),
    configured: Boolean(secret),
  })
}

export async function POST(request) {
  const secret = getTotpSecret()
  if (!secret) {
    return Response.json({ ok: false, message: "TOTP is not configured" }, { status: 503 })
  }

  const key = clientKey(request)
  const now = Date.now()
  const entry = attempts.get(key) || { count: 0, resetAt: now + 900000 }
  if (entry.resetAt < now) {
    entry.count = 0
    entry.resetAt = now + 900000
  }
  if (entry.count >= 10) {
    attempts.set(key, entry)
    return Response.json(
      { ok: false, message: "Too many attempts. Try again later." },
      { status: 429 }
    )
  }

  let body
  try {
    body = await request.json()
  } catch {
    return Response.json({ ok: false, message: "Invalid request" }, { status: 400 })
  }

  const code = String(body?.code || "").replace(/\D/g, "")
  if (!verifyTotpCode(secret, code, 1)) {
    entry.count += 1
    attempts.set(key, entry)
    return Response.json({ ok: false, message: "Invalid or expired code" }, { status: 401 })
  }

  attempts.delete(key)
  const store = await cookies()
  store.set(TOTP_COOKIE, totpCookieValue(secret), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  })

  return Response.json({ ok: true })
}
