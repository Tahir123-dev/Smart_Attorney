import { randomUUID } from "node:crypto"
import mongoose from "mongoose"
import { completeChat, estimateTokens } from "../../../../lib/ai-chat"
import { getAiConfig, isAiActive, isAiEnabledForUser } from "../../../../lib/ai-settings"
import { logAiUsage } from "../../../../lib/ai-usage"
import {
  buildGroundedSystemPrompt,
  buildOfflineRagReply,
  fetchRagAuthorities,
} from "../../../../lib/legal-rag-assistant"
import { extractFileText } from "../../../../lib/file-text"
import { getChatProfile } from "../../../../lib/chat-auth"
import { chatError, chatUnauthorized, databaseUnavailable, readJson } from "../../../../lib/chat-http"
import { createMessage, ensureConversation, findConversation, serializeMessage } from "../../../../lib/chat-service"
import { downloadObject } from "../../../../lib/telegram-storage"
import { transcribeLocalAudio } from "../../../../lib/speech-to-text"
import ChatFile from "../../../../models/ChatFile"
import ChatMessage from "../../../../models/ChatMessage"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const SYSTEM_PROMPT =
  "You are Smart Attorney's legal information assistant. Give clear, practical, plain-language guidance. Do not claim to be a lawyer and do not create an attorney-client relationship. Always recommend confirming jurisdiction-specific advice with a verified lawyer."

function cleanFileName(name) {
  return String(name || "attachment").replace(/[^a-zA-Z0-9._-]+/g, "_").slice(-120)
}

function dataUrl(fileType, bytes) {
  const type = String(fileType || "application/octet-stream").split(";")[0] || "application/octet-stream"
  return `data:${type};base64,${bytes.toString("base64")}`
}

async function buildAttachmentContent(files) {
  const textParts = []
  const content = []
  const notices = []
  let images = 0

  for (const file of files) {
    const name = cleanFileName(file.fileName)
    const type = String(file.fileType || "")
    const lower = name.toLowerCase()

    if (type.startsWith("image/")) {
      if (images >= 6) {
        notices.push(`${name}: image skipped because only six images can be sent at once.`)
        continue
      }
      try {
        const bytes = await downloadObject(file)
        if (bytes.length > 8 * 1024 * 1024) {
          notices.push(`${name}: image skipped because it is larger than 8 MB.`)
          continue
        }
        content.push({ type: "image_url", image_url: { url: dataUrl(type, bytes), detail: "auto" } })
        images += 1
      } catch (error) {
        notices.push(`${name}: image could not be read (${error instanceof Error ? error.message : "unknown error"}).`)
      }
      continue
    }

    if (type.startsWith("audio/") || /\.(mp3|wav|m4a|ogg|webm|aac|flac)$/i.test(name)) {
      try {
        const bytes = await downloadObject(file)
        const result = await transcribeLocalAudio(bytes, name)
        const spoken = String(result?.text || "").trim()
        if (spoken) textParts.push(`Voice note ${name}: ${spoken}`)
        else notices.push(`${name}: voice note could not be transcribed.`)
      } catch (error) {
        notices.push(`${name}: voice note could not be transcribed (${error instanceof Error ? error.message : "unknown error"}).`)
      }
      continue
    }

    if (type.startsWith("video/") || /\.(mp4|mov|avi|mkv|webm)$/i.test(name)) {
      notices.push(`${name}: video files cannot be analysed by this model. Only the file metadata was sent.`)
      textParts.push(`Video attachment: ${name} (${file.fileSize || 0} bytes) — not processed.`)
      continue
    }

    try {
      const bytes = await downloadObject(file)
      const extracted = await extractFileText({ buffer: bytes, fileName: name, fileType: type })
      if (extracted.text) textParts.push(`File ${name}:\n${extracted.text}`)
      else textParts.push(`File attachment: ${name} (${file.fileSize || 0} bytes)`)
      notices.push(...extracted.notices)
    } catch (error) {
      notices.push(`${name}: file could not be read (${error instanceof Error ? error.message : "unknown error"}).`)
    }
  }

  return { textParts, content, notices: [...new Set(notices)] }
}

async function conversationHistory(conversation) {
  const rows = await ChatMessage.find({ conversationId: conversation._id })
    .sort({ sentAt: -1 })
    .limit(10)
    .lean()
  const messages = []
  for (const row of rows.reverse()) {
    const serialized = await serializeMessage(row, "ai-assistant")
    const role = row.senderRole === "ai" ? "assistant" : row.senderRole === "system" ? "system" : "user"
    const text = String(serialized.text || "").trim()
    if (text) messages.push({ role, content: text })
  }
  return messages
}

export async function POST(request) {
  const profile = await getChatProfile(request)
  if (!profile) return chatUnauthorized()
  const body = await readJson(request)
  const text = String(body.text || "")
  const attachmentIds = Array.isArray(body.attachmentIds)
    ? body.attachmentIds.filter((id) => mongoose.isValidObjectId(id))
    : []

  try {
    let conversation
    if (body.conversationId) {
      conversation = await findConversation(body.conversationId, profile.id)
      if (!conversation || conversation.kind !== "ai") return chatError("AI conversation not found", 404)
    } else {
      conversation = await findConversation((await ensureConversation(profile, null, "ai")).id, profile.id)
    }

    const ids = [...new Set([...attachmentIds, body.voiceFileId].filter((id) => mongoose.isValidObjectId(id)))]
    const files = ids.length
      ? await ChatFile.find({ _id: { $in: ids }, conversationId: conversation._id }).lean()
      : []
    const { textParts, content, notices } = await buildAttachmentContent(files)
    const prompt = [text ? `Question: ${text}` : "", ...textParts].filter(Boolean).join("\n\n")

    if (!prompt.trim() && !content.length && !notices.length) {
      return chatError("A question, attachment, or voice note is required", 400)
    }

    if (!prompt.trim() && !content.length) {
      const replyText = `I could not use the attachment. ${notices.join(" ")}`
      const result = await createMessage({
        conversation,
        profile,
        text: replyText,
        clientMessageId: `ai-${randomUUID()}`,
        messageType: "text",
        senderRole: "ai",
        senderId: "ai-assistant",
        senderName: "Legal AI",
        metadata: {
          source: "ai",
          usedAI: false,
          model: "",
          inputTokens: 0,
          outputTokens: 0,
          totalTokens: 0,
          notices,
        },
      })
      return Response.json({
        reply: replyText,
        replyMessage: result.message,
        usedAI: false,
        error: "Attachment could not be read",
        notices,
      })
    }

    const [config, ragHits] = await Promise.all([
      getAiConfig(),
      fetchRagAuthorities(prompt, 3),
    ])
    const allowed = isAiActive(config) && (await isAiEnabledForUser(profile.email, config))
    const history = await conversationHistory(conversation)
    const groundedPrompt = buildGroundedSystemPrompt(SYSTEM_PROMPT, ragHits)
    const requestMessages = [
      { role: "system", content: groundedPrompt },
      ...history,
      { role: "user", content: [{ type: "text", text: prompt }, ...content] },
    ]
    const generated = allowed
      ? await completeChat({ config, messages: requestMessages })
      : {
          text: !config.enabled
            ? "AI assistant is currently disabled by the administrator."
            : !config.hasKey
              ? buildOfflineRagReply(prompt, ragHits)
              : "AI assistant is currently disabled for this account or outside its scheduled hours.",
          usedAI: false,
          error: "AI unavailable",
          model: config.model,
          messages: requestMessages.length,
          inputTokens: estimateTokens(prompt),
          outputTokens: 0,
          totalTokens: estimateTokens(prompt),
        }

    await logAiUsage({
      userKey: profile.email || profile.id,
      email: profile.email,
      label: profile.name || profile.email || profile.id,
      surface: "dashboard",
      model: generated.model || config.model,
      messages: generated.messages || 1,
      inputTokens: generated.inputTokens,
      outputTokens: generated.outputTokens,
      totalTokens: generated.totalTokens,
      success: generated.usedAI,
      error: generated.error || "",
    })

    const replyText = generated.usedAI && generated.text.trim()
      ? generated.text
      : `${generated.text || "The AI assistant could not answer."}${notices.length ? `\n\nNote: ${notices.join(" ")}` : ""}`
    const result = await createMessage({
      conversation,
      profile,
      text: replyText,
      clientMessageId: `ai-${randomUUID()}`,
      messageType: "text",
      senderRole: "ai",
      senderId: "ai-assistant",
      senderName: "Legal AI",
      metadata: {
        source: "ai",
        usedAI: generated.usedAI,
        model: generated.model || config.model,
        inputTokens: generated.inputTokens,
        outputTokens: generated.outputTokens,
        totalTokens: generated.totalTokens,
        notices,
      },
    })

    return Response.json({
      reply: replyText,
      replyMessage: result.message,
      usedAI: generated.usedAI,
      error: generated.error || "",
      notices,
    })
  } catch (error) {
    return databaseUnavailable(error)
  }
}
