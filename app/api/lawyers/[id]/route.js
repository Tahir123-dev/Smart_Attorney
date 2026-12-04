import { connectToDatabase } from "../../../../lib/db"
import { isObjectId, professionalImage } from "../../../../lib/appointment-service"
import User from "../../../../models/User"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]

function text(value, max = 2000) {
  return typeof value === "string" || typeof value === "number" ? String(value).trim().slice(0, max) : ""
}

function list(value, max = 20) {
  const raw = Array.isArray(value) ? value : text(value, 1000).split(",")
  return raw.map((item) => text(item, 100)).filter(Boolean).slice(0, max)
}

function firstArea(profile) {
  return list(profile.practiceAreas || profile.needs || profile.area || profile.service, 1)[0] || ""
}

function readAvailability(value) {
  const source = value && typeof value === "object" ? value : {}
  return DAYS.reduce((result, day) => {
    const entry = source[day] && typeof source[day] === "object" ? source[day] : {}
    result[day] = {
      start: text(entry.start, 20),
      end: text(entry.end, 20),
      enabled: Boolean(entry.enabled),
    }
    return result
  }, {})
}

export async function GET(request, context) {
  const params = context?.params ? await context.params : {}
  const id = text(params.id, 100)
  if (!isObjectId(id)) return Response.json({ error: "Invalid lawyer id" }, { status: 400 })

  try {
    await connectToDatabase()
    const user = await User.findOne({
      _id: id,
      role: { $in: ["lawyer", "firm"] },
      approvalStatus: "approved",
    }).lean()
    if (!user) return Response.json({ error: "Professional not found" }, { status: 404 })

    const profile = user.profile || {}
    const lawyer = {
      id: user._id.toString(),
      name: text(user.name) || text(profile.fullname, 200) || text(profile.firmname, 200) || text(user.email, 200),
      type: user.role === "firm" ? "Firm" : "Lawyer",
      area: firstArea(profile),
      city: text(profile.city, 200),
      bio: text(profile.bio || profile.about),
      firmName: text(profile.firmName || profile.firmname, 200),
      image: professionalImage(user),
      price: text(profile.price || profile.hourlyRate, 200),
      fee: text(profile.fee || profile.hourlyRate || profile.price, 200),
      practiceAreas: list(profile.practiceAreas || profile.needs || profile.area || profile.service),
      about: text(profile.about || profile.bio),
      acceptingNewClients: profile.acceptingNewClients !== false,
      availability: readAvailability(profile.availability),
      verified: user.approvalStatus === "approved",
    }

    return Response.json({ lawyer }, { headers: { "Cache-Control": "no-store" } })
  } catch {
    return Response.json({ error: "Unable to load professional" }, { status: 500 })
  }
}
