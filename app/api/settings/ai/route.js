import { isAdmin } from "../../../../lib/auth"
import {
  getAiConfig,
  getAiSettings,
  isAiActive,
  saveAiSettings,
} from "../../../../lib/ai-settings"
import { recordAudit } from "../../../../lib/audit"

export const runtime = "nodejs"

function view(config) {
  return {
    enabled: config.enabled,
    hasKey: config.hasKey,
    keyPreview: config.keyPreview,
    apiBase: config.apiBase,
    model: config.model,
    schedule: config.schedule,
    active: isAiActive(config),
  }
}

function validTime(value) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(String(value || ""))
}

export async function GET() {
  if (!(await isAdmin())) return Response.json({ error: "Unauthorized" }, { status: 401 })
  return Response.json(view(await getAiConfig()))
}

export async function PATCH(request) {
  if (!(await isAdmin())) return Response.json({ error: "Unauthorized" }, { status: 401 })
  const body = await request.json().catch(() => ({}))
  const current = await getAiSettings()
  const next = {
    ...current,
    schedule: { ...current.schedule },
  }

  if (typeof body.enabled === "boolean") next.enabled = body.enabled
  if (typeof body.model === "string") next.model = body.model.trim()

  if (body.schedule && typeof body.schedule === "object") {
    if (typeof body.schedule.enabled === "boolean") next.schedule.enabled = body.schedule.enabled
    if (typeof body.schedule.offAt === "string") {
      if (!validTime(body.schedule.offAt)) return Response.json({ error: "Invalid off time" }, { status: 400 })
      next.schedule.offAt = body.schedule.offAt
    }
    if (typeof body.schedule.onAt === "string") {
      if (!validTime(body.schedule.onAt)) return Response.json({ error: "Invalid on time" }, { status: 400 })
      next.schedule.onAt = body.schedule.onAt
    }
  }

  await saveAiSettings(next)
  const config = await getAiConfig()
  if (typeof body.enabled === "boolean" && body.enabled !== current.enabled) {
    await recordAudit(body.enabled ? "Enabled AI assistant" : "Disabled AI assistant", "AI settings")
  }
  if (body.schedule?.enabled !== undefined && body.schedule.enabled !== current.schedule.enabled) {
    await recordAudit(body.schedule.enabled ? "Enabled AI schedule" : "Disabled AI schedule", "AI settings")
  }
  return Response.json(view(config))
}
