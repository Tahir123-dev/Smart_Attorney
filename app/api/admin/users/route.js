import { getServerSession } from "next-auth/next"
import { authOptions } from "../../../../lib/auth-options"
import { connectToDatabase } from "../../../../lib/db"
import { isAdminEmail } from "../../../../lib/admin"
import { isValidEmail, normalizeEmail } from "../../../../lib/otp"
import { deleteUserCascade } from "../../../../lib/delete-user"
import { recordAudit } from "../../../../lib/audit"
import User from "../../../../models/User"

export const runtime = "nodejs"

const roles = ["user", "lawyer", "firm", "admin"]

async function requireAdmin() {
  const session = await getServerSession(authOptions)
  const email = normalizeEmail(session?.user?.email)
  if (session?.user?.role === "admin" || isAdminEmail(email)) return session
  return null
}

function view(user) {
  return {
    id: user._id?.toString() || "",
    email: user.email || "",
    name: user.name || "",
    role: user.role || "user",
    approvalStatus: user.approvalStatus || "approved",
    createdAt: user.createdAt || null,
  }
}

export async function GET() {
  if (!(await requireAdmin())) {
    return Response.json({ error: "Unauthorized" }, { status: 401 })
  }

  try {
    await connectToDatabase()
    const users = await User.find({}).sort({ createdAt: -1 }).limit(500).lean()
    return Response.json({ users: users.map(view) })
  } catch {
    return Response.json({ error: "Unable to load users" }, { status: 500 })
  }
}

export async function POST(request) {
  if (!(await requireAdmin())) {
    return Response.json({ error: "Unauthorized" }, { status: 401 })
  }

  try {
    const body = await request.json()
    const email = normalizeEmail(body?.email)
    const name = String(body?.name || "").trim()
    const role = String(body?.role || "user")

    if (!isValidEmail(email)) {
      return Response.json({ error: "A valid email is required" }, { status: 400 })
    }
    if (!roles.includes(role)) {
      return Response.json({ error: "Invalid role" }, { status: 400 })
    }

    await connectToDatabase()
    const update = { name, role }
    if (role === "lawyer" || role === "firm") update.approvalStatus = "pending"
    const user = await User.findOneAndUpdate(
      { email },
      { $set: update, $setOnInsert: { googleId: "", image: "" } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    )

    await recordAudit("Created user", email, `Role: ${role}`)
    return Response.json({ ok: true, user: view(user) })
  } catch {
    return Response.json({ error: "Unable to add user" }, { status: 500 })
  }
}

export async function PATCH(request) {
  if (!(await requireAdmin())) {
    return Response.json({ error: "Unauthorized" }, { status: 401 })
  }

  try {
    const body = await request.json()
    const email = normalizeEmail(body?.email)
    const role = String(body?.role || "")

    if (!isValidEmail(email)) {
      return Response.json({ error: "A valid email is required" }, { status: 400 })
    }
    if (!roles.includes(role)) {
      return Response.json({ error: "Invalid role" }, { status: 400 })
    }
    if (isAdminEmail(email) && role !== "admin") {
      return Response.json({ error: "The owner account must stay admin" }, { status: 403 })
    }

    await connectToDatabase()
    const update = { role }
    if (role === "lawyer" || role === "firm") update.approvalStatus = "pending"
    const user = await User.findOneAndUpdate({ email }, { $set: update }, { new: true })
    if (!user) {
      return Response.json({ error: "User not found" }, { status: 404 })
    }

    await recordAudit("Changed role", email, `Role: ${role}`)
    return Response.json({ ok: true, user: view(user) })
  } catch {
    return Response.json({ error: "Unable to update role" }, { status: 500 })
  }
}

export async function DELETE(request) {
  if (!(await requireAdmin())) {
    return Response.json({ error: "Unauthorized" }, { status: 401 })
  }

  try {
    const body = await request.json()
    const email = normalizeEmail(body?.email)
    if (!isValidEmail(email)) {
      return Response.json({ error: "A valid email is required" }, { status: 400 })
    }
    if (isAdminEmail(email)) {
      return Response.json({ error: "The owner account cannot be removed" }, { status: 403 })
    }

    await connectToDatabase()
    const removed = await deleteUserCascade(email)
    if (!removed) {
      return Response.json({ error: "User not found" }, { status: 404 })
    }
    await recordAudit("Removed account", email)
    return Response.json({ ok: true })
  } catch {
    return Response.json({ error: "Unable to remove user" }, { status: 500 })
  }
}
