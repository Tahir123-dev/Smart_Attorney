import { getServerSession } from "next-auth/next"
import { authOptions } from "../../../lib/auth-options"
import { isAdminEmail } from "../../../lib/admin"
import { connectToDatabase } from "../../../lib/db"
import { normalizeEmail } from "../../../lib/otp"
import AuditLog from "../../../models/AuditLog"

export const runtime = "nodejs"

async function requireAdmin() {
  const session = await getServerSession(authOptions)
  const email = normalizeEmail(session?.user?.email)
  return session?.user?.role === "admin" || isAdminEmail(email)
}

function view(row) {
  return {
    id: row._id?.toString() || "",
    admin: row.admin || "Admin",
    adminEmail: row.adminEmail || "",
    action: row.action || "",
    target: row.target || "",
    details: row.details || "",
    time: row.createdAt ? new Date(row.createdAt).toISOString() : "",
  }
}

export async function GET(request) {
  if (!(await requireAdmin())) {
    return Response.json({ error: "Unauthorized" }, { status: 401 })
  }

  try {
    const { searchParams } = new URL(request.url)
    const all = searchParams.get("all") === "true"
    const requested = Number(searchParams.get("limit") || 100)
    const limit = Number.isFinite(requested) ? Math.min(Math.max(Math.trunc(requested), 1), 1000) : 100

    await connectToDatabase()
    const query = AuditLog.find({}).sort({ createdAt: -1 })
    if (!all) query.limit(limit)
    const rows = await query.lean()
    const total = await AuditLog.countDocuments()

    return Response.json({ logs: rows.map(view), total })
  } catch {
    return Response.json({ error: "Unable to load audit log" }, { status: 500 })
  }
}
