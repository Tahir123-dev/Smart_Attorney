import { getServerSession } from "next-auth/next"
import { authOptions } from "./auth-options"
import { ADMIN_EMAIL } from "./admin"
import { connectToDatabase } from "./db"
import { normalizeEmail } from "./otp"
import AuditLog from "../models/AuditLog"

export async function recordAudit(action, target = "", details = "") {
  try {
    const session = await getServerSession(authOptions)
    const email = normalizeEmail(session?.user?.email) || ADMIN_EMAIL
    const name = String(session?.user?.name || "").trim() || email.split("@")[0] || "Admin"
    await connectToDatabase()
    await AuditLog.create({
      admin: name,
      adminEmail: email,
      action: String(action || "Admin action"),
      target: String(target || ""),
      details: String(details || ""),
    })
  } catch {}
}
