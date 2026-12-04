import { isAdmin } from "../../../../../lib/auth"
import { recordAudit } from "../../../../../lib/audit"
import { connectToDatabase } from "../../../../../lib/db"
import { normalizeEmail } from "../../../../../lib/otp"
import AiUserSetting from "../../../../../models/AiUserSetting"
import User from "../../../../../models/User"

export const runtime = "nodejs"

export async function GET() {
  if (!(await isAdmin())) return Response.json({ error: "Unauthorized" }, { status: 401 })
  await connectToDatabase()
  const users = await User.find({}).sort({ name: 1, email: 1 }).limit(1000).lean()
  const settings = await AiUserSetting.find({}).lean()
  const disabled = new Set(settings.filter((row) => row.enabled === false).map((row) => row.email))
  return Response.json({
    users: users.map((user) => ({
      email: user.email,
      name: user.name || "",
      role: user.role || "user",
      enabled: !disabled.has(user.email),
    })),
  })
}

export async function PATCH(request) {
  if (!(await isAdmin())) return Response.json({ error: "Unauthorized" }, { status: 401 })
  const body = await request.json().catch(() => ({}))
  const email = normalizeEmail(body.email)
  if (!email || typeof body.enabled !== "boolean") {
    return Response.json({ error: "Email and enabled flag are required" }, { status: 400 })
  }
  await connectToDatabase()
  await AiUserSetting.findOneAndUpdate(
    { email },
    { $set: { enabled: body.enabled } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  )
  await recordAudit(body.enabled ? "Enabled AI access" : "Disabled AI access", email)
  return Response.json({ email, enabled: body.enabled })
}
