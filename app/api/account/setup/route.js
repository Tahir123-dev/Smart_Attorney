import { getServerSession } from "next-auth/next"
import { authOptions } from "../../../../lib/auth-options"
import { connectToDatabase } from "../../../../lib/db"
import { hashPassword } from "../../../../lib/password"
import { isAdminEmail } from "../../../../lib/admin"
import { inferOnboardingComplete, isProfessionalRole } from "../../../../lib/auth-intent"
import { normalizeEmail } from "../../../../lib/otp"
import User from "../../../../models/User"

export const runtime = "nodejs"

export async function POST(request) {
  const session = await getServerSession(authOptions)
  const email = normalizeEmail(session?.user?.email)
  if (!email) {
    return Response.json({ error: "Unauthorized" }, { status: 401 })
  }

  try {
    const body = await request.json()
    const mode = String(body?.mode || "")
    const name = String(body?.name || "").trim()
    const password = String(body?.password || "")
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      return Response.json({ error: "Use at least 8 characters with a letter and a number" }, { status: 400 })
    }

    if (mode === "reset") {
      await connectToDatabase()
      const user = await User.findOneAndUpdate(
        { email },
        { $set: { passwordHash: hashPassword(password), mustSetup: false } },
        { new: true, runValidators: true }
      )
      if (!user) return Response.json({ error: "Account not found" }, { status: 404 })
      return Response.json({
        ok: true,
        user: {
          email: user.email,
          name: user.name,
          role: user.role,
          mustSetup: !!user.mustSetup,
          onboardingComplete: !!user.onboardingComplete,
        },
      })
    }

    if (!name) {
      return Response.json({ error: "Full name is required" }, { status: 400 })
    }

    const requested = String(body?.role || "").trim()
    const requestedRole = requested === "client" ? "user" : requested

    await connectToDatabase()
    const existing = await User.findOne({ email }).lean()
    const role = isAdminEmail(email)
      ? "admin"
      : ["user", "lawyer", "firm"].includes(requestedRole)
        ? requestedRole
        : existing?.role || "user"
    const profileComplete = !!existing?.profile && Object.keys(existing.profile).length > 0
    const update = {
      name,
      passwordHash: hashPassword(password),
      mustSetup: false,
      role,
      onboardingComplete: inferOnboardingComplete({ ...(existing || {}), email, role }),
    }
    if (isProfessionalRole(role) && !profileComplete) update.approvalStatus = "pending"

    const user = await User.findOneAndUpdate(
      { email },
      { $set: update },
      { new: true, runValidators: true }
    )
    if (!user) {
      return Response.json({ error: "Account not found" }, { status: 404 })
    }

    return Response.json({
      ok: true,
      user: {
        email: user.email,
        name: user.name,
        role: user.role,
        mustSetup: !!user.mustSetup,
        onboardingComplete: !!user.onboardingComplete,
      },
    })
  } catch {
    return Response.json({ error: "Unable to save account details" }, { status: 500 })
  }
}
