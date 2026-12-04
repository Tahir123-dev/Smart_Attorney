import { createHash } from "node:crypto"
import { completeChat, estimateTokens } from "../../../../lib/ai-chat"
import { getAiConfig, isAiActive } from "../../../../lib/ai-settings"
import { logAiUsage } from "../../../../lib/ai-usage"
import { buildGroundedSystemPrompt, fetchRagAuthorities } from "../../../../lib/legal-rag-assistant"
import { connectToDatabase } from "../../../../lib/db"
import HomeChatMessage from "../../../../models/HomeChatMessage"
import HomeChatUsage from "../../../../models/HomeChatUsage"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const DAILY_LIMIT = 10

const SYSTEM_PROMPT =
  "You are Smart Attorney's legal information assistant. Give clear, practical, plain-language guidance. Do not claim to be a lawyer and do not create an attorney-client relationship. Always recommend confirming jurisdiction-specific advice with a verified lawyer."

function clientIp(request) {
  const forwarded = String(request.headers.get("x-forwarded-for") || "")
  const real = String(request.headers.get("x-real-ip") || "")
  const value = forwarded.split(",")[0]?.trim() || real.trim()
  return value || "unknown"
}

function visitorHash(request) {
  const ip = clientIp(request)
  const pepper = process.env.NEXTAUTH_SECRET || process.env.TOTP_SECRET || "smart-attorney-home-chat"
  return createHash("sha256").update(`${pepper}:${ip}`).digest("hex")
}

function dayKey() {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, "0")
  const day = String(now.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

async function remainingMessages(hash, day) {
  const row = await HomeChatUsage.findOne({ key: `${hash}:${day}` }).lean()
  return Math.max(0, DAILY_LIMIT - Number(row?.count || 0))
}

async function consumeMessage(hash, day) {
  const key = `${hash}:${day}`
  const existing = await HomeChatUsage.findOne({ key }).lean()
  if (existing) {
    const updated = await HomeChatUsage.updateOne(
      { _id: existing._id, count: { $lt: DAILY_LIMIT } },
      { $inc: { count: 1 } }
    )
    return updated.modifiedCount === 1
  }
  try {
    await HomeChatUsage.create({ key, visitorHash: hash, day, count: 1 })
    return true
  } catch (error) {
    if (error?.code !== 11000) throw error
    const updated = await HomeChatUsage.updateOne(
      { key, count: { $lt: DAILY_LIMIT } },
      { $inc: { count: 1 } }
    )
    return updated.modifiedCount === 1
  }
}

export async function GET(request) {
  try {
    await connectToDatabase()
    const hash = visitorHash(request)
    const day = dayKey()
    const rows = await HomeChatMessage.find({ visitorHash: hash })
      .sort({ createdAt: 1 })
      .limit(50)
      .lean()
    return Response.json({
      messages: rows.map((row) => ({
        role: row.role,
        text: row.text,
        createdAt: row.createdAt,
      })),
      remaining: await remainingMessages(hash, day),
      limit: DAILY_LIMIT,
    })
  } catch {
    return Response.json({ messages: [], remaining: DAILY_LIMIT, limit: DAILY_LIMIT })
  }
}

export async function POST(request) {
  const body = await request.json().catch(() => ({}))
  const text = String(body.text || "").trim().slice(0, 4000)
  if (!text) return Response.json({ error: "A question is required" }, { status: 400 })

  const hash = visitorHash(request)
  const day = dayKey()
  const label = `Visitor (${hash.slice(0, 8)})`
  const config = await getAiConfig()

  try {
    await connectToDatabase()

    if (!isAiActive(config)) {
      const reason = !config.enabled
        ? "AI assistant is currently disabled by the administrator."
        : !config.hasKey
          ? "AI assistant is not configured yet."
          : "AI assistant is currently outside its scheduled hours."
      await logAiUsage({
        userKey: hash,
        ip: hash,
        label,
        surface: "home",
        model: config.model,
        messages: 1,
        inputTokens: estimateTokens(text),
        totalTokens: estimateTokens(text),
        success: false,
        error: reason,
      })
      return Response.json({ reply: reason, usedAI: false, error: reason, remaining: await remainingMessages(hash, day) })
    }

    const accepted = await consumeMessage(hash, day)
    if (!accepted) {
      const reason = `You have reached today's ${DAILY_LIMIT}-message limit. Please try again tomorrow.`
      return Response.json({ reply: reason, usedAI: false, error: reason, remaining: 0 }, { status: 429 })
    }

    const [history, ragHits] = await Promise.all([
      HomeChatMessage.find({ visitorHash: hash })
        .sort({ createdAt: 1 })
        .limit(20)
        .lean(),
      fetchRagAuthorities(text, 3),
    ])
    const requestMessages = [
      { role: "system", content: buildGroundedSystemPrompt(SYSTEM_PROMPT, ragHits) },
      ...history.map((row) => ({ role: row.role, content: row.text })),
      { role: "user", content: text },
    ]
    const result = await completeChat({ config, messages: requestMessages })
    const reply = result.usedAI && result.text.trim()
      ? result.text
      : `The AI assistant could not answer: ${result.error || "unknown error"}`

    await HomeChatMessage.create([
      { visitorHash: hash, role: "user", text, model: config.model, usedAI: false },
      { visitorHash: hash, role: "assistant", text: reply, model: result.model || config.model, usedAI: result.usedAI },
    ])

    await logAiUsage({
      userKey: hash,
      ip: hash,
      label,
      surface: "home",
      model: result.model || config.model,
      messages: result.messages || 3,
      inputTokens: result.inputTokens,
      outputTokens: result.outputTokens,
      totalTokens: result.totalTokens,
      success: result.usedAI,
      error: result.error,
    })

    return Response.json({
      reply,
      usedAI: result.usedAI,
      error: result.error,
      remaining: await remainingMessages(hash, day),
    })
  } catch (error) {
    return Response.json(
      { reply: "The assistant is temporarily unavailable. Please try again shortly.", usedAI: false, error: error instanceof Error ? error.message : "unknown error" },
      { status: 500 }
    )
  }
}
