import { cookies } from "next/headers"
import { AUTH_INTENT_COOKIE, sanitizeIntent } from "../../../../lib/auth-intent"

export const runtime = "nodejs"

function decodeIntent(value) {
  try {
    return sanitizeIntent(value ? JSON.parse(decodeURIComponent(value)) : {})
  } catch {
    return sanitizeIntent({})
  }
}

export async function GET() {
  const store = await cookies()
  return Response.json({ intent: decodeIntent(store.get(AUTH_INTENT_COOKIE)?.value) })
}

export async function POST(request) {
  const body = await request.json().catch(() => ({}))
  const intent = sanitizeIntent(body)
  const store = await cookies()
  store.set(AUTH_INTENT_COOKIE, encodeURIComponent(JSON.stringify(intent)), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 15,
  })
  return Response.json({ ok: true, intent })
}

export async function DELETE() {
  const store = await cookies()
  store.delete(AUTH_INTENT_COOKIE)
  return Response.json({ ok: true })
}
