import { connectToDatabase } from "./db"
import { normalizeEmail } from "./otp"
import Setting from "../models/Setting"
import AiUserSetting from "../models/AiUserSetting"

const KEY = "ai.settings"

const DEFAULTS = {
  enabled: true,
  model: "",
  schedule: { enabled: false, offAt: "23:00", onAt: "08:00" },
}

function normalize(value) {
  const source = value && typeof value === "object" ? value : {}
  return {
    enabled: source.enabled !== false,
    model: String(source.model || ""),
    schedule: {
      enabled: Boolean(source.schedule?.enabled),
      offAt: String(source.schedule?.offAt || DEFAULTS.schedule.offAt),
      onAt: String(source.schedule?.onAt || DEFAULTS.schedule.onAt),
    },
  }
}

function toMinutes(value) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(value || ""))
  if (!match) return -1
  const hours = Number(match[1])
  const minutes = Number(match[2])
  if (hours > 23 || minutes > 59) return -1
  return hours * 60 + minutes
}

export function maskKey(value) {
  const key = String(value || "")
  if (!key) return ""
  if (key.length <= 8) return "•".repeat(key.length)
  return `${key.slice(0, 3)}••••${key.slice(-4)}`
}

export async function getAiSettings() {
  try {
    await connectToDatabase()
    const row = await Setting.findOne({ key: KEY }).lean()
    return normalize(row?.value)
  } catch {
    return normalize(DEFAULTS)
  }
}

export async function saveAiSettings(value) {
  await connectToDatabase()
  const settings = normalize(value)
  await Setting.findOneAndUpdate(
    { key: KEY },
    { $set: { value: settings } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  )
  return settings
}

export async function getAiConfig() {
  const settings = await getAiSettings()
  const apiKey = process.env.AI_API_KEY || process.env.GEMINI_API_KEY || process.env.OPENAI_API_KEY || ""
  const isGemini = (
    Boolean(process.env.GEMINI_API_KEY)
    || apiKey.startsWith("AIza")
    || apiKey.startsWith("AQ.")
    || String(process.env.AI_BASE_URL || "").includes("generativelanguage.googleapis.com")
  )
  let rawBase = process.env.AI_BASE_URL || process.env.AI_API_BASE || ""
  if (isGemini && (!rawBase || rawBase.includes("127.0.0.1") || rawBase.includes("localhost"))) {
    rawBase = "https://generativelanguage.googleapis.com/v1beta/openai"
  } else if (!rawBase && process.env.OPENAI_API_KEY) {
    rawBase = "https://api.openai.com/v1"
  }
  const apiBase = String(rawBase).replace(/\/$/, "")
  const envModel = process.env.AI_CHAT_MODEL && process.env.AI_CHAT_MODEL !== "auto" ? process.env.AI_CHAT_MODEL : ""
  const defaultModel = isGemini ? "gemini-3.5-flash-lite" : "gpt-4o-mini"
  const model = settings.model || envModel || defaultModel
  return {
    ...settings,
    apiKey,
    apiBase,
    model,
    hasKey: Boolean(apiKey),
    keyPreview: maskKey(apiKey),
  }
}

export function isAiActive(config) {
  if (!config?.enabled || !config?.hasKey) return false
  if (!config.schedule?.enabled) return true
  const off = toMinutes(config.schedule.offAt)
  const on = toMinutes(config.schedule.onAt)
  if (off < 0) return true
  const now = new Date()
  const current = now.getHours() * 60 + now.getMinutes()
  if (on < 0 || on === off) return current < off
  if (off < on) return current < off || current >= on
  return current >= off || current < on
}

export async function isAiEnabledForUser(email, config) {
  if (!config?.enabled) return false
  const normalized = normalizeEmail(email)
  if (!normalized) return true
  try {
    await connectToDatabase()
    const row = await AiUserSetting.findOne({ email: normalized }).lean()
    return row?.enabled !== false
  } catch {
    return true
  }
}
