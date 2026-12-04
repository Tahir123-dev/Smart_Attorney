import { getChatProfile } from "../../../../lib/chat-auth"
import { chatUnauthorized } from "../../../../lib/chat-http"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(request) {
  const profile = await getChatProfile(request)
  if (!profile) return chatUnauthorized()
  return Response.json({ profile })
}
