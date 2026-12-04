import { getChatProfile } from "../../../lib/chat-auth"
import { chatError, chatUnauthorized, databaseUnavailable } from "../../../lib/chat-http"
import { connectToDatabase } from "../../../lib/db"
import { uploadObject } from "../../../lib/telegram-storage"
import ChatFile from "../../../models/ChatFile"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const MAX_FILE_SIZE = 50 * 1024 * 1024

function cleanName(name) {
  return String(name || "file").replace(/[^a-zA-Z0-9._-]+/g, "_").slice(-120)
}

function serializeDocument(file) {
  return {
    id: file._id?.toString?.() || String(file.id),
    name: file.fileName || "file",
    type: file.fileType || "application/octet-stream",
    size: file.fileSize || 0,
    url: `/api/chat/files/${file._id || file.id}`,
    purpose: file.purpose || "document",
    uploadedBy: file.uploadedBy || "",
    sharedWith: (file.sharedWith || []).map(String),
    createdAt: file.createdAt ? new Date(file.createdAt).toISOString() : "",
  }
}

export async function GET(request) {
  const profile = await getChatProfile(request)
  if (!profile) return chatUnauthorized()
  try {
    await connectToDatabase()
    const files = await ChatFile.find({
      scope: "case",
      $or: [{ uploadedBy: profile.id }, { sharedWith: profile.id }],
    }).sort({ createdAt: -1 }).lean()
    return Response.json({ documents: files.map(serializeDocument), profile })
  } catch (error) {
    return databaseUnavailable(error)
  }
}

export async function POST(request) {
  const profile = await getChatProfile(request)
  if (!profile) return chatUnauthorized()
  const form = await request.formData()
  const uploads = form.getAll("files").filter(
    (item) => item && typeof item !== "string" && typeof item.arrayBuffer === "function" && item.size > 0
  )
  if (!uploads.length) return chatError("At least one file is required", 400)
  if (uploads.some((file) => file.size > MAX_FILE_SIZE)) {
    return chatError("Each file must be 50MB or smaller", 413)
  }

  try {
    await connectToDatabase()
    const saved = []
    for (const [index, upload] of uploads.entries()) {
      const fileName = cleanName(upload.name)
      const storageKey = `case-${profile.id}-${Date.now()}-${index}-${fileName}`
      const stored = await uploadObject({
        storageKey,
        buffer: Buffer.from(await upload.arrayBuffer()),
        contentType: upload.type || "application/octet-stream",
        fileName,
      })
      const file = await ChatFile.create({
        uploadedBy: profile.id,
        purpose: "document",
        scope: "case",
        sharedWith: [],
        fileName,
        fileType: upload.type || "application/octet-stream",
        fileSize: upload.size || 0,
        storageProvider: stored.provider,
        objectId: stored.objectId,
        storagePath: stored.objectId,
      })
      saved.push(serializeDocument(file))
    }
    return Response.json({ documents: saved }, { status: 201 })
  } catch (error) {
    return databaseUnavailable(error)
  }
}
