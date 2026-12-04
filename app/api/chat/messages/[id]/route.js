import mongoose from "mongoose"
import { getChatProfile } from "../../../../../lib/chat-auth"
import { chatError, chatUnauthorized, databaseUnavailable, readJson } from "../../../../../lib/chat-http"
import { findConversation, removeMessages } from "../../../../../lib/chat-service"
import ChatMessage from "../../../../../models/ChatMessage"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function DELETE(request, context) {
  const profile = await getChatProfile(request)
  if (!profile) return chatUnauthorized()
  const { id } = await context.params
  const body = await readJson(request)
  const conversationId = body.conversationId || request.nextUrl.searchParams.get("conversationId")

  if (!mongoose.isValidObjectId(id) || !conversationId) {
    return chatError("A valid message id and conversationId are required", 400)
  }

  try {
    const conversation = await findConversation(conversationId, profile.id)
    if (!conversation) return chatError("Conversation not found", 404)
    const message = await ChatMessage.findOne({ _id: id, conversationId })
    if (!message) return chatError("Message not found", 404)
    if (message.senderId !== profile.id) {
      return chatError("You cannot delete this message", 403)
    }

    const ids = await removeMessages(conversationId, [id], profile.id)
    return Response.json({ ok: true, ids })
  } catch (error) {
    return databaseUnavailable(error)
  }
}
