import { connectToDatabase } from "../../../../lib/db"
import { hashPassword } from "../../../../lib/password"
import { isAdminEmail } from "../../../../lib/admin"
import { isProfessionalRole } from "../../../../lib/auth-intent"
import { isValidEmail, normalizeEmail } from "../../../../lib/otp"
import User from "../../../../models/User"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function POST(request) {
  const body = await request.json().catch(() => ({}))
  const name = String(body?.name || "").trim().slice(0, 120)
  const email = normalizeEmail(body?.email)
  const password = String(body?.password || "")
  const requested = String(body?.role || "client").trim().toLowerCase()
  const role = requested === "lawyer" || requested === "firm" ? requested : "user"

  if (!name) return Response.json({ error: "Full name is required" }, { status: 400 })
  if (!isValidEmail(email)) return Response.json({ error: "A valid email is required" }, { status: 400 })
  if (isAdminEmail(email)) return Response.json({ error: "This email cannot be registered" }, { status: 403 })
  if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return Response.json({ error: "Use at least 8 characters with a letter and a number" }, { status: 400 })
  }

  try {
    await connectToDatabase()
    const existing = await User.findOne({ email }).lean()
    if (existing) {
      const msg =
        existing.googleId && !existing.passwordHash
          ? "An account with this email already exists via Google. Please sign in with Google."
          : "An account with this email already exists. Please sign in."
      return Response.json({ error: msg }, { status: 409 })
    }

    const professional = isProfessionalRole(role)
    const user = await User.create({
      email,
      name,
      role,
      passwordHash: hashPassword(password),
      mustSetup: false,
      // Clients are ready immediately; lawyers/firms complete their profile and wait for admin approval.
      onboardingComplete: !professional,
      approvalStatus: professional ? "pending" : "approved",
      rejectionReason: "",
      googleId: "",
      image: "",
    })

    return Response.json({
      ok: true,
      user: {
        email: user.email,
        name: user.name,
        role: user.role,
        approvalStatus: user.approvalStatus,
      },
    })
  } catch (error) {
    if (error?.code === 11000) {
      return Response.json({ error: "An account with this email already exists. Please sign in." }, { status: 409 })
    }
    const message = error instanceof Error ? error.message : ""
    if (/ECONNREFUSED|ENOTFOUND|whitelist|Could not connect|timed out/i.test(message)) {
      return Response.json({ error: "Database is unavailable. Please try again shortly." }, { status: 503 })
    }
    return Response.json({ error: "Unable to create account" }, { status: 500 })
  }
}
