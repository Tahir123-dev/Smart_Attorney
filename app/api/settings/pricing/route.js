import { NextResponse } from "next/server"
import { connectToDatabase } from "../../../../lib/db"
import { getSession } from "../../../../lib/auth"
import { recordAudit } from "../../../../lib/audit"
import Setting from "../../../../models/Setting"

export const dynamic = "force-dynamic"

const KEY = "pricing.visible"

async function isPricingEnabled() {
  await connectToDatabase()
  const row = await Setting.findOne({ key: KEY }).lean()
  return row?.value?.enabled !== false
}

export async function GET() {
  try {
    return NextResponse.json({ enabled: await isPricingEnabled() })
  } catch {
    return NextResponse.json({ enabled: true })
  }
}

export async function PATCH(request) {
  const session = await getSession()
  if (!session || session.user?.role !== "admin") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const body = await request.json().catch(() => ({}))
  if (typeof body.enabled !== "boolean") {
    return NextResponse.json({ error: "enabled must be a boolean" }, { status: 400 })
  }

  try {
    await connectToDatabase()
    await Setting.findOneAndUpdate(
      { key: KEY },
      { $set: { value: { enabled: body.enabled } } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    )
    await recordAudit(body.enabled ? "Enabled pricing section" : "Disabled pricing section", "Home page")
    return NextResponse.json({ enabled: body.enabled })
  } catch {
    return NextResponse.json({ error: "Unable to save pricing setting" }, { status: 500 })
  }
}
