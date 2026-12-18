import { getChatProfile } from "../../../../lib/chat-auth"
import { chatError, chatUnauthorized, databaseUnavailable } from "../../../../lib/chat-http"
import { findConversation } from "../../../../lib/chat-service"
import { chatChannels, prepareChatRelay, subscribeChat } from "../../../../lib/chat-events"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(request) {
  const profile = await getChatProfile(request)
  if (!profile) return chatUnauthorized()
  const conversationId = request.nextUrl.searchParams.get("conversationId")
  if (!conversationId) return chatError("conversationId is required", 400)

  try {
    const conversation = await findConversation(conversationId, profile.id)
    if (!conversation) return chatError("Conversation not found", 404)
  } catch (error) {
    return databaseUnavailable(error)
  }

  await prepareChatRelay()
  const encoder = new TextEncoder()
  let unsubscribe = () => {}
  let heartbeat = null

  const stream = new ReadableStream({
    start(controller) {
      unsubscribe = subscribeChat(
        [chatChannels.conversation(conversationId), chatChannels.user(profile.id)],
        controller
      )
      controller.enqueue(
        encoder.encode(
          `event: connected\ndata: ${JSON.stringify({ conversationId, profileId: profile.id })}\n\n`
        )
      )
      heartbeat = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(": ping\n\n"))
        } catch {
          clearInterval(heartbeat)
          unsubscribe()
        }
      }, 20000)
      request.signal.addEventListener("abort", () => {
        clearInterval(heartbeat)
        unsubscribe()
        try {
          controller.close()
        } catch {}
      }, { once: true })
    },
    cancel() {
      clearInterval(heartbeat)
      unsubscribe()
    },
  })

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  })
}
