import { getServerSession } from "next-auth/next"
import { authOptions } from "../../../../lib/auth-options"
import { connectToDatabase } from "../../../../lib/db"
import { isAdminEmail } from "../../../../lib/admin"
import { normalizeEmail } from "../../../../lib/otp"
import { recordAudit } from "../../../../lib/audit"
import User from "../../../../models/User"

export const runtime = "nodejs"

async function requireAdmin() {
  const session = await getServerSession(authOptions)
  const email = normalizeEmail(session?.user?.email)
  return session?.user?.role === "admin" || isAdminEmail(email)
}

function view(user) {
  const profile = user.profile || {}
  return {
    id: user._id?.toString() || "",
    email: user.email || "",
    name: user.name || "",
    role: user.role || "",
    approvalStatus: user.approvalStatus || "approved",
    rejectionReason: user.rejectionReason || "",
    createdAt: user.createdAt || null,
    barId: profile.barid || profile.barId || "",
    bar: profile.bar || "",
    firmName: profile.firmname || profile.firmName || "",
    registrationNo: profile.reg || "",
    partner: profile.partner || "",
    city: profile.city || "",
    phone: profile.ph || profile.phone || "",
    needs: Array.isArray(profile.needs) ? profile.needs : [],
  }
}

export async function GET() {
  if (!(await requireAdmin())) {
    return Response.json({ error: "Unauthorized" }, { status: 401 })
  }

  try {
    await connectToDatabase()
    const users = await User.find({
      role: { $in: ["lawyer", "firm"] },
      approvalStatus: "pending",
    })
      .sort({ createdAt: -1 })
      .limit(500)
      .lean()
    return Response.json({ users: users.map(view) })
  } catch {
    return Response.json({ error: "Unable to load verifications" }, { status: 500 })
  }
}

export async function PATCH(request) {
  if (!(await requireAdmin())) {
    return Response.json({ error: "Unauthorized" }, { status: 401 })
  }

  try {
    const body = await request.json().catch(() => ({}))
    const email = normalizeEmail(body?.email)
    const status = String(body?.status || "")
    if (!email) {
      return Response.json({ error: "A valid email is required" }, { status: 400 })
    }
    if (!["approved", "rejected"].includes(status)) {
      return Response.json({ error: "Invalid verification status" }, { status: 400 })
    }

    await connectToDatabase()
    const user = await User.findOneAndUpdate(
      { email },
      {
        $set: {
          approvalStatus: status,
          rejectionReason: status === "rejected" ? String(body?.reason || "").trim().slice(0, 500) : "",
        },
      },
      { new: true, runValidators: true }
    )
    if (!user) {
      return Response.json({ error: "User not found" }, { status: 404 })
    }

    await recordAudit(status === "approved" ? "Approved verification" : "Rejected verification", user.name || email, status === "rejected" ? String(body?.reason || "").trim() : "")
    return Response.json({ ok: true, user: view(user) })
  } catch {
    return Response.json({ error: "Unable to update verification" }, { status: 500 })
  }
}
