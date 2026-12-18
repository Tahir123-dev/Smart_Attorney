import { getChatProfile } from "../../../../lib/chat-auth"
import { chatError, chatUnauthorized, databaseUnavailable } from "../../../../lib/chat-http"
import { getArchivedMessages, scheduleChatArchive } from "../../../../lib/chat-archive"
import { readCachedMessages, writeCachedMessages } from "../../../../lib/chat-cache"
import {
  findConversation,
  markConversationRead,
  serializeConversation,
  serializeMessage,
} from "../../../../lib/chat-service"
import ChatMessage from "../../../../models/ChatMessage"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const RECENT_LIMIT = 300

function messageTime(message) {
  const value = new Date(message?.sentAt || message?.createdAt || "").getTime()
  return Number.isFinite(value) ? value : 0
}

function uniqueMessages(messages) {
  const byId = new Map()
  messages.forEach((message) => {
    const key = String(message?.id || `${messageTime(message)}-${byId.size}`)
    if (!byId.has(key)) byId.set(key, message)
  })
  return [...byId.values()].sort((left, right) => messageTime(left) - messageTime(right))
}

export async function GET(request) {
  const profile = await getChatProfile(request)
  if (!profile) return chatUnauthorized()
  const params = request.nextUrl.searchParams
  const conversationId = params.get("conversationId")
  if (!conversationId) return chatError("conversationId is required", 400)
  const beforeRaw = params.get("before")
  const beforeTime = beforeRaw ? new Date(beforeRaw).getTime() : NaN
  if (beforeRaw && !Number.isFinite(beforeTime)) return chatError("before must be a valid date", 400)
  const limit = Math.max(1, Math.min(200, Number(params.get("limit")) || 100))

  try {
    const conversation = await findConversation(conversationId, profile.id)
    if (!conversation) return chatError("Conversation not found", 404)
    const cleared = Boolean(conversation.clearedFor?.some((entry) => entry.profileId === profile.id))

    if (cleared) {
      await markConversationRead(conversationId, profile.id)
      return Response.json({
        conversation: serializeConversation(conversation, profile.id),
        messages: [],
        hasMore: false,
        profile,
      })
    }

    if (beforeRaw) {
      const deleted = await ChatMessage.find({
        conversationId,
        "deletedFor.profileId": profile.id,
      }).select("_id").lean()
      const deletedIds = new Set(deleted.map((item) => item._id.toString()))
      const cached = await readCachedMessages(profile.id, conversationId, Infinity)
      const cachedMessages = cached ? cached.messages.filter((item) => !deletedIds.has(String(item.id))) : []
      const archived = await getArchivedMessages(conversationId, beforeTime, profile.id, limit)
      const older = uniqueMessages([
        ...cachedMessages.filter((item) => messageTime(item) < beforeTime),
        ...archived.filter((item) => !deletedIds.has(String(item.id))),
      ])
      const messages = older.slice(-limit)
      const oldest = messages[0] ? new Date(messageTime(messages[0])).toISOString() : null
      const more = oldest
        ? (await getArchivedMessages(conversationId, messageTime(messages[0]), profile.id, 1)).length > 0
          || cachedMessages.some((item) => messageTime(item) < messageTime(messages[0]))
        : false
      if (messages.length) await writeCachedMessages(profile.id, conversationId, messages)
      await markConversationRead(conversationId, profile.id)
      return Response.json({
        conversation: serializeConversation(conversation, profile.id),
        messages,
        hasMore: more,
        profile,
      })
    }

    const cached = params.get("fresh") === "1" ? null : await readCachedMessages(profile.id, conversationId)
    if (cached && !cached.stale) {
      const messages = cached.messages.slice(-RECENT_LIMIT)
      const oldest = messages[0]
      const hasMore = cached.messages.length > RECENT_LIMIT || (oldest
        ? (await getArchivedMessages(conversationId, messageTime(oldest), profile.id, 1)).length > 0
        : false)
      await markConversationRead(conversationId, profile.id)
      return Response.json({
        conversation: serializeConversation(conversation, profile.id),
        messages,
        hasMore,
        profile,
      })
    }

    const documents = await ChatMessage.find({
      conversationId,
      "deletedFor.profileId": { $ne: profile.id },
    })
      .sort({ sentAt: -1 })
      .limit(RECENT_LIMIT + 1)
      .lean()

    const hasMore = documents.length > RECENT_LIMIT
    const messages = await Promise.all(
      documents.slice(0, RECENT_LIMIT).reverse().map((message) => serializeMessage(message, profile.id))
    )
    await writeCachedMessages(profile.id, conversationId, messages)
    scheduleChatArchive(conversationId, messages)
    await markConversationRead(conversationId, profile.id)

    return Response.json({
      conversation: serializeConversation(conversation, profile.id),
      messages,
      hasMore,
      profile,
    })
  } catch (error) {
    return databaseUnavailable(error)
  }
}
