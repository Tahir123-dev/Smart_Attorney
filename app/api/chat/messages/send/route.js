import { randomUUID } from "node:crypto"
import mongoose from "mongoose"
import { completeChat, estimateTokens } from "../../../../../lib/ai-chat"
import { getAiConfig, isAiActive, isAiEnabledForUser } from "../../../../../lib/ai-settings"
import { logAiUsage } from "../../../../../lib/ai-usage"
import { getChatProfile } from "../../../../../lib/chat-auth"
import { chatError, chatUnauthorized, databaseUnavailable, readJson } from "../../../../../lib/chat-http"
import { createMessage, findConversation } from "../../../../../lib/chat-service"
import {
  buildGroundedSystemPrompt,
  buildOfflineRagReply,
  extractAiPrompt,
  fetchRagAuthorities,
  hasAiMention,
} from "../../../../../lib/legal-rag-assistant"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const MESSAGE_TYPES = ["text", "file", "audio", "video", "image", "system"]
const P2P_AI_SYSTEM =
  "You are Smart Attorney's in-consultation Legal AI assistant summoned via @ai inside a client-lawyer conversation. Give concise, accurate guidance grounded in Pakistani law without forming an attorney-client relationship."

export async function POST(request) {
  const profile = await getChatProfile(request)
  if (!profile) return chatUnauthorized()
  const body = await readJson(request)
  const conversationId = body.conversationId
  const text = String(body.text || "")
  const attachmentIds = Array.isArray(body.attachmentIds)
    ? body.attachmentIds.filter((id) => mongoose.isValidObjectId(id))
    : []

  if (!conversationId) return chatError("conversationId is required", 400)
  if (!text.trim() && !attachmentIds.length) return chatError("A message or attachment is required", 400)

  const messageType = MESSAGE_TYPES.includes(body.messageType)
    ? body.messageType
    : attachmentIds.length
      ? "file"
      : "text"

  try {
    const conversation = await findConversation(conversationId, profile.id)
    if (!conversation) return chatError("Conversation not found", 404)

    const result = await createMessage({
      conversation,
      profile,
      text,
      attachmentIds,
      clientMessageId: body.clientMessageId ? String(body.clientMessageId) : undefined,
      messageType,
      recordedAt: body.recordedAt,
      metadata: { source: body.source || "dashboard" },
    })

    let aiReplyMessage = null
    if (result.created && conversation.kind === "p2p" && hasAiMention(text)) {
      const prompt = extractAiPrompt(text)
      const [config, ragHits] = await Promise.all([
        getAiConfig(),
        fetchRagAuthorities(prompt, 3),
      ])
      const allowed = isAiActive(config) && (await isAiEnabledForUser(profile.email, config))

      let replyText = ""
      let usedAI = false
      if (allowed) {
        const groundedSystem = buildGroundedSystemPrompt(P2P_AI_SYSTEM, ragHits)
        const generated = await completeChat({
          config,
          messages: [
            { role: "system", content: groundedSystem },
            { role: "user", content: prompt },
          ],
        })
        usedAI = generated.usedAI && Boolean(generated.text.trim())
        replyText = usedAI ? generated.text : buildOfflineRagReply(prompt, ragHits)

        await logAiUsage({
          userKey: profile.email || profile.id,
          email: profile.email,
          label: profile.name || profile.email || profile.id,
          surface: "p2p-mention",
          model: generated.model || config.model,
          messages: generated.messages || 2,
          inputTokens: generated.inputTokens,
          outputTokens: generated.outputTokens,
          totalTokens: generated.totalTokens,
          success: usedAI,
          error: generated.error || "",
        }).catch(() => {})
      } else {
        replyText = !config.enabled
          ? "Legal AI assistant is currently disabled by the administrator."
          : buildOfflineRagReply(prompt, ragHits)
        await logAiUsage({
          userKey: profile.email || profile.id,
          email: profile.email,
          label: profile.name || profile.email || profile.id,
          surface: "p2p-mention",
          model: config.model,
          messages: 1,
          inputTokens: estimateTokens(prompt),
          totalTokens: estimateTokens(prompt),
          success: false,
          error: !config.hasKey ? "API key not configured" : "AI unavailable",
        }).catch(() => {})
      }

      const aiMsg = await createMessage({
        conversation,
        profile,
        text: replyText,
        clientMessageId: `ai-mention-${randomUUID()}`,
        messageType: "text",
        senderRole: "ai",
        senderId: "ai-assistant",
        senderName: "Legal AI",
        metadata: {
          source: "p2p-mention",
          usedAI,
          ragCitations: ragHits.map((h) => h.citation).filter(Boolean),
        },
      })
      aiReplyMessage = aiMsg.message
    }

    return Response.json(
      aiReplyMessage ? { ...result.message, aiReplyMessage } : result.message,
      { status: result.created ? 201 : 200 }
    )
  } catch (error) {
    return databaseUnavailable(error)
  }
}
