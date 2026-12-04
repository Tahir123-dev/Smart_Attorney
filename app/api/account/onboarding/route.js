import { getServerSession } from "next-auth/next"
import { authOptions } from "../../../../lib/auth-options"
import { connectToDatabase } from "../../../../lib/db"
import { normalizeEmail } from "../../../../lib/otp"
import User from "../../../../models/User"

export const runtime = "nodejs"

function clean(value) {
  if (typeof value === "string") return value.trim().slice(0, 500)
  if (Array.isArray(value)) return value.map(clean).filter(Boolean).slice(0, 20)
  return ""
}

function cleanImageUrl(value) {
  const image = typeof value === "string" ? value.trim() : ""
  if (!image || image.length > 500) return ""
  if (/^\/assets\/[^\s]+$/i.test(image) || /^https?:\/\/[^\s]+$/i.test(image) || /^data:image\/(png|jpeg|jpg|webp|gif);base64,[^\s]+$/i.test(image)) return image
  return ""
}

export async function POST(request) {
  const session = await getServerSession(authOptions)
  const email = normalizeEmail(session?.user?.email)
  if (!email) {
    return Response.json({ error: "Unauthorized" }, { status: 401 })
  }

  try {
    const body = await request.json().catch(() => ({}))
    const profile = {}
    Object.keys(body || {}).forEach((key) => {
      if (!["role", "name", "image", "profileImage"].includes(key)) profile[key] = clean(body[key])
    })
    const image = cleanImageUrl(body?.profileImage || body?.image || body?.profile?.image)

    await connectToDatabase()
    const user = await User.findOne({ email }).lean()
    if (!user) {
      return Response.json({ error: "Account not found" }, { status: 404 })
    }

    const isProfessional = user.role === "lawyer" || user.role === "firm"
    if (isProfessional && !image) {
      return Response.json({ error: "A profile photo is required" }, { status: 400 })
    }
    if (image) profile.image = image

    const name = clean(body?.fullname || body?.firmname || body?.partner || body?.name)
    const update = {
      profile,
      approvalStatus: isProfessional ? "pending" : "approved",
      rejectionReason: "",
      onboardingComplete: true,
    }
    if (image) update.image = image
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
        approvalStatus: saved.approvalStatus,
        onboardingComplete: !!saved.onboardingComplete,
      },
    })
  } catch {
    return Response.json({ error: "Unable to save onboarding details" }, { status: 500 })
  }
}
