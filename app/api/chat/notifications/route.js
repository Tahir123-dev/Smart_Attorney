import mongoose from "mongoose"
import { getChatProfile } from "../../../../lib/chat-auth"
import { chatUnauthorized, databaseUnavailable, readJson } from "../../../../lib/chat-http"
import { listNotifications, markNotificationsRead } from "../../../../lib/chat-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(request) {
  const profile = await getChatProfile(request)
  if (!profile) return chatUnauthorized()
  try {
    return await listNotifications(profile.id).then((result) => Response.json(result))
  } catch (error) {
    return databaseUnavailable(error)
  }
}

export async function POST(request) {
  const profile = await getChatProfile(request)
  if (!profile) return chatUnauthorized()
  const body = await readJson(request)
  const ids = Array.isArray(body.ids) ? body.ids.filter((id) => mongoose.isValidObjectId(id)) : []
  try {
    const count = await markNotificationsRead(profile.id, ids)
    return Response.json({ ok: true, count })
  } catch (error) {
    return databaseUnavailable(error)
  }
}
