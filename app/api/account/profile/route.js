import { getServerSession } from "next-auth/next"
import { authOptions } from "../../../../lib/auth-options"
import { connectToDatabase } from "../../../../lib/db"
import { normalizeEmail } from "../../../../lib/otp"
import User from "../../../../models/User"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]

function clean(value, max = 500) {
  if (Array.isArray(value)) return value.map((item) => clean(item, max)).filter(Boolean).slice(0, 20)
  return typeof value === "string" || typeof value === "number" ? String(value).trim().slice(0, max) : ""
}

function readAvailability(value) {
  const source = value && typeof value === "object" ? value : {}
  return DAYS.reduce((result, day) => {
    const entry = source[day] && typeof source[day] === "object" ? source[day] : {}
    result[day] = {
      start: clean(entry.start, 20),
      end: clean(entry.end, 20),
      enabled: Boolean(entry.enabled),
    }
    return result
  }, {})
}

export async function GET() {
  const session = await getServerSession(authOptions)
  const email = normalizeEmail(session?.user?.email)
  if (!email) return Response.json({ error: "Unauthorized" }, { status: 401 })

  try {
    await connectToDatabase()
    const user = await User.findOne({ email }).lean()
    if (!user) return Response.json({ error: "Account not found" }, { status: 404 })
    return Response.json({
      profile: {
        name: user.name || "",
        practiceAreas: clean(user.profile?.practiceAreas),
        hourlyRate: clean(user.profile?.hourlyRate, 100),
        about: clean(user.profile?.about, 2000),
        availability: readAvailability(user.profile?.availability),
        acceptingNewClients: user.profile?.acceptingNewClients !== false,
      },
    })
  } catch {
    return Response.json({ error: "Unable to load profile" }, { status: 500 })
  }
}

export async function POST(request) {
  const session = await getServerSession(authOptions)
  const email = normalizeEmail(session?.user?.email)
  if (!email) return Response.json({ error: "Unauthorized" }, { status: 401 })

  try {
    const body = await request.json().catch(() => ({}))
    const input = body?.profile && typeof body.profile === "object" ? body.profile : {}
    await connectToDatabase()
    const existing = await User.findOne({ email }).lean()
    if (!existing) return Response.json({ error: "Account not found" }, { status: 404 })

    const profile = {
      ...(existing.profile || {}),
      practiceAreas: clean(input.practiceAreas, 500),
      hourlyRate: clean(input.hourlyRate, 100),
      about: clean(input.about, 2000),
      availability: readAvailability(input.availability),
      acceptingNewClients: input.acceptingNewClients !== false,
    }
    const name = clean(body?.name, 200)
    const update = { profile }
    if (name) update.name = name

    const saved = await User.findOneAndUpdate(
      { email },
      { $set: update },
      { new: true, runValidators: true }
    )

    return Response.json({
      ok: true,
      user: {
        email: saved.email,
        name: saved.name,
        role: saved.role,
        profile: saved.profile,
      },
    })
  } catch {
    return Response.json({ error: "Unable to save profile" }, { status: 500 })
  }
}
