import { getChatProfile } from "../../../lib/chat-auth"
import { createAppointment, isObjectId, listAppointments } from "../../../lib/appointment-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

function text(value, max = 1000) {
  return typeof value === "string" || typeof value === "number" ? String(value).trim().slice(0, max) : ""
}

export async function GET(request) {
  const profile = await getChatProfile(request)
  if (!profile) return Response.json({ error: "Unauthorized" }, { status: 401 })

  try {
    const appointments = await listAppointments(profile.id)
    return Response.json({ appointments }, { headers: { "Cache-Control": "no-store" } })
  } catch {
    return Response.json({ error: "Unable to load appointments" }, { status: 500 })
  }
}

export async function POST(request) {
  const profile = await getChatProfile(request)
  if (!profile) return Response.json({ error: "Unauthorized" }, { status: 401 })
  if (profile.role !== "client") {
    return Response.json({ error: "Only clients can book appointments" }, { status: 403 })
  }

  const body = await request.json().catch(() => null)
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return Response.json({ error: "Invalid request body" }, { status: 400 })
  }

  const lawyerId = text(body.lawyerId, 100)
  const rawStart = text(body.start, 40)
  const rawEnd = text(body.end, 40)
  const reason = text(body.reason, 1000)
  if (!isObjectId(lawyerId) || !rawStart || !rawEnd) {
    return Response.json({ error: "A valid lawyer and time range are required" }, { status: 400 })
  }

  const start = new Date(rawStart)
  const end = new Date(rawEnd)
  const now = Date.now()
  if (
    !Number.isFinite(start.getTime()) ||
    !Number.isFinite(end.getTime()) ||
    end <= start ||
    start.getTime() < now - 60 * 1000
  ) {
    return Response.json({ error: "Invalid appointment time" }, { status: 400 })
  }

  try {
    const result = await createAppointment({ profile, lawyerId, start, end, reason })
    if (result.error) {
      return Response.json({ error: result.error }, { status: result.status })
    }
    return Response.json({ appointment: result.appointment }, { headers: { "Cache-Control": "no-store" } })
  } catch {
    return Response.json({ error: "Unable to book appointment" }, { status: 500 })
  }
}
