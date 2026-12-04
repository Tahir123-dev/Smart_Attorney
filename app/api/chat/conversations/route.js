import { getChatProfile, findChatPeer } from "../../../../lib/chat-auth"
import { chatError, chatUnauthorized, databaseUnavailable, readJson } from "../../../../lib/chat-http"
import { ensureConversation, listConversations } from "../../../../lib/chat-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(request) {
  const profile = await getChatProfile(request)
  if (!profile) return chatUnauthorized()
  try {
    const conversations = await listConversations(profile.id)
    return Response.json({ conversations, profile })
  } catch (error) {
    return databaseUnavailable(error)
  }
}

export async function POST(request) {
  const profile = await getChatProfile(request)
  if (!profile) return chatUnauthorized()
  const body = await readJson(request)
  const kind = body.kind === "ai" ? "ai" : "p2p"
  const peer = kind === "p2p" ? await findChatPeer(profile, body.peerId) : null

  if (kind === "p2p" && !peer) {
    return chatError("Contact not available", 403)
  }

  try {
    const conversation = await ensureConversation(profile, peer, kind)
    return Response.json({ conversation, profile })
  } catch (error) {
    return databaseUnavailable(error)
  }
}
