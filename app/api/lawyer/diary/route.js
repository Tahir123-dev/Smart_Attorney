import { getChatProfile } from "../../../../lib/chat-auth"
import { connectToDatabase } from "../../../../lib/db"
import { listAppointments } from "../../../../lib/appointment-service"
import DiaryEntry, { toDiaryEntryItem } from "../../../../models/DiaryEntry"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const NOTE_TYPES = [
  "Case note", "Call summary", "Client update", "Filing deadline", "Hearing",
  "Court order", "Discovery request", "Document review", "Evidence note",
  "Legal research", "Meeting summary", "Motion deadline", "Payment reminder",
  "Statute deadline", "Strategy note", "Subpoena deadline", "Witness note", "Follow-up",
]

function text(value, max = 200) {
  return typeof value === "string" || typeof value === "number" ? String(value).trim().slice(0, max) : ""
}

export async function GET(request) {
  const profile = await getChatProfile(request)
  if (!profile) return Response.json({ error: "Unauthorized" }, { status: 401 })
  if (profile.role !== "lawyer") return Response.json({ error: "Forbidden" }, { status: 403 })

  try {
    await connectToDatabase()
    const records = await DiaryEntry.find({ lawyerId: text(profile.id, 200) }).sort({ date: -1, createdAt: -1 }).limit(500).lean()
    const appointments = await listAppointments(profile.id)
    return Response.json(
      { entries: records.map(toDiaryEntryItem), appointments },
      { headers: { "Cache-Control": "no-store" } }
    )
  } catch {
    return Response.json({ error: "Unable to load diary" }, { status: 500 })
  }
}

export async function POST(request) {
  const profile = await getChatProfile(request)
  if (!profile) return Response.json({ error: "Unauthorized" }, { status: 401 })
  if (profile.role !== "lawyer") return Response.json({ error: "Forbidden" }, { status: 403 })

  const body = await request.json().catch(() => null)
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return Response.json({ error: "Invalid request body" }, { status: 400 })
  }

  const date = text(body.date, 10)
  const title = text(body.title, 240)
  const type = NOTE_TYPES.includes(text(body.type, 40)) ? text(body.type, 40) : "Case note"
  const clientId = text(body.clientId, 200)
  const visibleToClient = body.visibleToClient === true && Boolean(clientId)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !title) {
    return Response.json({ error: "A valid date and details are required" }, { status: 400 })
  }

  try {
    await connectToDatabase()
    const created = await DiaryEntry.create({
      lawyerId: text(profile.id, 200),
      date,
      title,
      details: text(body.details, 4000),
      matter: text(body.matter),
      clientId,
      clientName: text(body.clientName),
      clientEmail: text(body.clientEmail),
      type,
      status: /deadline/i.test(type) ? "Due soon" : "Logged",
      dueAt: body.dueAt ? new Date(text(body.dueAt, 40)) : null,
      visibleToClient,
    })
    return Response.json({ entry: toDiaryEntryItem(created) }, { headers: { "Cache-Control": "no-store" } })
  } catch {
    return Response.json({ error: "Unable to save diary entry" }, { status: 500 })
  }
}
