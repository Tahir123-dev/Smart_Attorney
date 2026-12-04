import mongoose from "mongoose"
import { getChatProfile } from "../../../../../lib/chat-auth"
import { chatError, chatUnauthorized, databaseUnavailable, readJson } from "../../../../../lib/chat-http"
import { findConversation, removeMessages } from "../../../../../lib/chat-service"
import ChatMessage from "../../../../../models/ChatMessage"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function DELETE(request) {
  const profile = await getChatProfile(request)
  if (!profile) return chatUnauthorized()
  const body = await readJson(request)
  const conversationId = body.conversationId
  const ids = Array.isArray(body.ids) ? body.ids.filter((id) => mongoose.isValidObjectId(id)) : []

  if (!conversationId || !ids.length) {
    return chatError("conversationId and at least one valid message id are required", 400)
  }

  try {
    const conversation = await findConversation(conversationId, profile.id)
    if (!conversation) return chatError("Conversation not found", 404)
    const owned = await ChatMessage.find({
      _id: { $in: ids },
      conversationId,
      senderId: profile.id,
    })
      .select("_id")
      .lean()
    const removed = await removeMessages(conversationId, owned.map((message) => message._id), profile.id)
    return Response.json({ ok: true, ids: removed })
  } catch (error) {
    return databaseUnavailable(error)
  }
}
