import { getChatProfile } from "../../../../lib/chat-auth"
import { chatError, chatUnauthorized, databaseUnavailable } from "../../../../lib/chat-http"
import { findConversation, serializeFile } from "../../../../lib/chat-service"
import { uploadObject } from "../../../../lib/telegram-storage"
import ChatFile from "../../../../models/ChatFile"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const MAX_FILE_SIZE = 50 * 1024 * 1024
const PURPOSES = ["attachment", "audio", "media"]

function cleanName(name) {
  return String(name || "file").replace(/[^a-zA-Z0-9._-]+/g, "_").slice(-120)
}

export async function POST(request) {
  const profile = await getChatProfile(request)
  if (!profile) return chatUnauthorized()
  const form = await request.formData()
  const conversationId = String(form.get("conversationId") || "")
  const purpose = PURPOSES.includes(form.get("purpose")) ? form.get("purpose") : "attachment"
  const uploads = form.getAll("files").filter(
    (item) => item && typeof item !== "string" && typeof item.arrayBuffer === "function" && item.size > 0
  )

  if (!conversationId) return chatError("conversationId is required", 400)
  if (!uploads.length) return chatError("At least one file is required", 400)
  if (uploads.some((file) => file.size > MAX_FILE_SIZE)) {
    return chatError("Each file must be 50MB or smaller", 413)
  }

  try {
    const conversation = await findConversation(conversationId, profile.id)
    if (!conversation) return chatError("Conversation not found", 404)

    const saved = []
    for (const [index, upload] of uploads.entries()) {
      const buffer = Buffer.from(await upload.arrayBuffer())
      const fileName = cleanName(upload.name)
      const storageKey = `${conversationId}-${Date.now()}-${index}-${fileName}`
      const stored = await uploadObject({
        storageKey,
        buffer,
        contentType: upload.type || "application/octet-stream",
        fileName,
      })
      const file = await ChatFile.create({
        conversationId,
        uploadedBy: profile.id,
        purpose,
        fileName,
        fileType: upload.type || "application/octet-stream",
        fileSize: upload.size || buffer.length,
        storageProvider: stored.provider,
        objectId: stored.objectId,
        telegramMessageId: stored.messageId || null,
        storagePath: stored.objectId,
      })
      saved.push(serializeFile(file))
    }

    return Response.json({ files: saved }, { status: 201 })
  } catch (error) {
    return databaseUnavailable(error)
  }
}
