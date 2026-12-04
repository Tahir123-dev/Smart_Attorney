import { getChatProfile } from "../../../../lib/chat-auth"
import { getAvailability, isObjectId } from "../../../../lib/appointment-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

function queryValue(request, key) {
  const direct = request?.nextUrl?.searchParams?.get?.(key)
  if (typeof direct === "string") return direct.trim()
  try {
    return new URL(request.url).searchParams.get(key)?.trim() || ""
  } catch {
    return ""
  }
}

export async function GET(request) {
  const profile = await getChatProfile(request)
  if (!profile) return Response.json({ error: "Unauthorized" }, { status: 401 })

  const lawyerId = queryValue(request, "lawyerId")
  const dateValue = queryValue(request, "date")
  if (!isObjectId(lawyerId) || !/^\d{4}-\d{2}-\d{2}$/.test(dateValue)) {
    return Response.json({ error: "A valid lawyer and date are required" }, { status: 400 })
  }

  const date = new Date(`${dateValue}T00:00:00.000Z`)
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== dateValue) {
    return Response.json({ error: "Invalid date" }, { status: 400 })
  }

  try {
    const availability = await getAvailability(lawyerId, date)
    if (!availability) return Response.json({ error: "Professional not found" }, { status: 404 })
    return Response.json(availability, { headers: { "Cache-Control": "no-store" } })
  } catch {
    return Response.json({ error: "Unable to load availability" }, { status: 500 })
  }
}
