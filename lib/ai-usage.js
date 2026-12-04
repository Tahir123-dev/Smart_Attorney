import { connectToDatabase } from "./db"
import AiUsage from "../models/AiUsage"

export async function logAiUsage(entry) {
  try {
    const email = String(entry.email || "")
    const ip = String(entry.ip || "")
    await connectToDatabase()
    await AiUsage.create({
      userKey: entry.userKey || email || ip || "anonymous",
      email,
      label: String(entry.label || email || (ip ? `Visitor (${ip})` : "Visitor")),
      ip,
      surface: String(entry.surface || "dashboard"),
      model: String(entry.model || ""),
      messages: Math.max(1, Number(entry.messages) || 1),
      inputTokens: Math.max(0, Number(entry.inputTokens) || 0),
      outputTokens: Math.max(0, Number(entry.outputTokens) || 0),
      totalTokens: Math.max(0, Number(entry.totalTokens) || 0),
      success: entry.success !== false,
      error: String(entry.error || ""),
    })
  } catch {}
}
