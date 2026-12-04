import { getChatProfile } from "../../../../../lib/chat-auth"
import { chatError, chatUnauthorized, databaseUnavailable, readJson } from "../../../../../lib/chat-http"
import { clearConversation, findConversation } from "../../../../../lib/chat-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function DELETE(request) {
  const profile = await getChatProfile(request)
  if (!profile) return chatUnauthorized()
  const body = await readJson(request)
  const conversationId = body.conversationId || request.nextUrl.searchParams.get("conversationId")
  if (!conversationId) return chatError("conversationId is required", 400)

  try {
    const conversation = await findConversation(conversationId, profile.id)
    if (!conversation) return chatError("Conversation not found", 404)
    await clearConversation(conversation, profile.id)
    return Response.json({ ok: true, profileId: profile.id })
  } catch (error) {
    return databaseUnavailable(error)
  }
}
