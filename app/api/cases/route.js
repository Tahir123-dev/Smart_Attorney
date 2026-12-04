import { getChatProfile } from "../../../lib/chat-auth"
import { connectToDatabase } from "../../../lib/db"
import { isObjectId } from "../../../lib/appointment-service"
import Case, { toCaseItem } from "../../../models/Case"
import User from "../../../models/User"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

function text(value, max = 200) {
  return typeof value === "string" || typeof value === "number" ? String(value).trim().slice(0, max) : ""
}

export async function GET(request) {
  const profile = await getChatProfile(request)
  if (!profile) return Response.json({ error: "Unauthorized" }, { status: 401 })

  try {
    await connectToDatabase()
    const records = await Case.find({
      $or: [{ clientId: profile.id }, { lawyerId: profile.id }],
    })
      .sort({ openedAt: -1 })
      .limit(200)
      .lean()

    const ids = [...new Set(records.map((record) => String(record.lawyerId || "")).filter(isObjectId))]
    const users = ids.length ? await User.find({ _id: { $in: ids } }).lean() : []
    const names = new Map(
      users.map((user) => [
        user._id.toString(),
        text(user.name) || text(user.profile?.fullname) || text(user.profile?.firmname) || text(user.email),
      ])
    )

    const cases = records.map((record) => toCaseItem(record, names.get(String(record.lawyerId)) || ""))
    return Response.json({ cases }, { headers: { "Cache-Control": "no-store" } })
  } catch {
    return Response.json({ error: "Unable to load cases" }, { status: 500 })
  }
}
