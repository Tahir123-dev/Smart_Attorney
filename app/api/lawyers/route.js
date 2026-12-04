import { connectToDatabase } from "../../../lib/db"
import User from "../../../models/User"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

function text(value) {
  return String(value || "").trim()
}

function firstArea(profile) {
  const raw = profile.needs || profile.practiceAreas || profile.area || profile.service || ""
  const value = Array.isArray(raw) ? raw[0] : String(raw).split(",")[0]
  return text(value) || "General"
}

function fee(profile) {
  const value = profile.fee || profile.hourlyRate || profile.price || ""
  const numeric = Number(String(value).replace(/[^\d.]/g, ""))
  if (numeric > 0) return `PKR ${numeric.toLocaleString("en-PK")}`
  return text(value) || "Contact for fee"
}

function photo(user) {
  const profile = user.profile || {}
  const value = profile.image || profile.photo || profile.avatar || user.image || ""
  const clean = text(value)
  return /^(https?:\/\/|\/|data:image\/)/.test(clean) ? clean : ""
}

export async function GET() {
  try {
    await connectToDatabase()
    const users = await User.find({
      role: { $in: ["lawyer", "firm"] },
      approvalStatus: "approved",
    })
      .sort({ name: 1 })
      .limit(200)
      .lean()

    const lawyers = users.map((user) => {
      const profile = user.profile || {}
      const rawRating = profile.rating
      const rating =
        typeof rawRating === "number" && Number.isFinite(rawRating)
          ? rawRating
          : typeof rawRating === "string" && rawRating.trim()
            ? rawRating.trim()
            : ""
      return {
        id: user._id.toString(),
        name: text(user.name) || text(profile.fullname) || text(profile.firmname) || text(user.email),
        type: user.role === "firm" ? "Firm" : "Lawyer",
        area: firstArea(profile),
        city: text(profile.city),
        price: fee(profile),
        bio: text(profile.bio) || text(profile.about),
        firmName: text(profile.firmName) || text(profile.firmname),
        image: photo(user),
        ...(rating !== "" ? { rating } : {}),
      }
    })

    return Response.json({ lawyers }, { headers: { "Cache-Control": "no-store" } })
  } catch {
    return Response.json({ error: "Unable to load lawyers" }, { status: 500 })
  }
}
