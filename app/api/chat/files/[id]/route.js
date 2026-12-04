import { getChatProfile } from "../../../../../lib/chat-auth"
import { chatError, chatUnauthorized, databaseUnavailable } from "../../../../../lib/chat-http"
import { findConversation } from "../../../../../lib/chat-service"
import { downloadObject } from "../../../../../lib/telegram-storage"
import ChatFile from "../../../../../models/ChatFile"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(request, context) {
  const profile = await getChatProfile(request)
  if (!profile) return chatUnauthorized()
  const { id } = await context.params

  try {
    const file = await ChatFile.findById(id)
    if (!file) return chatError("File not found", 404)
    if (file.scope === "case") {
      const shared = (file.sharedWith || []).map(String)
      if (file.uploadedBy !== profile.id && !shared.includes(profile.id)) return chatError("File not found", 404)
    } else {
      const conversation = await findConversation(String(file.conversationId), profile.id)
      if (!conversation) return chatError("File not found", 404)
    }

    const full = await downloadObject(file)
    const total = full.length
    const range = request.headers.get("range") || ""
    const match = /^bytes=(\d*)-(\d*)$/.exec(range)

    let start = 0
    let end = total - 1
    let status = 200
    if (match) {
      if (match[1]) start = Number(match[1])
      if (match[2]) end = Number(match[2])
      else if (match[1]) end = total - 1
      if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start > end || start >= total) {
        return new Response(null, {
          status: 416,
          headers: { "Content-Range": `bytes */${total}` },
        })
      }
      end = Math.min(end, total - 1)
      status = 206
    }

    const chunk = full.subarray(start, end + 1)
    const safeName = String(file.fileName || "file").replace(/["\r\n]/g, "_")
    const headers = new Headers({
      "Content-Type": file.fileType || "application/octet-stream",
      "Content-Length": String(chunk.length),
      "Content-Disposition": `inline; filename="${safeName}"`,
      "Accept-Ranges": "bytes",
      "Cache-Control": "private, max-age=0",
      "X-Content-Type-Options": "nosniff",
    })
    if (status === 206) headers.set("Content-Range", `bytes ${start}-${end}/${total}`)

    return new Response(new Uint8Array(chunk), { status, headers })
  } catch (error) {
    return databaseUnavailable(error)
  }
}
