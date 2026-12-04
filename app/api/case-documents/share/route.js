import mongoose from "mongoose"
import { getChatProfile } from "../../../../lib/chat-auth"
import { chatError, chatUnauthorized, databaseUnavailable, readJson } from "../../../../lib/chat-http"
import { connectToDatabase } from "../../../../lib/db"
import ChatConversation from "../../../../models/ChatConversation"
import ChatFile from "../../../../models/ChatFile"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

function stringList(value) {
  if (Array.isArray(value)) return value.map((item) => String(item || "")).filter(Boolean)
  if (typeof value === "string" && value) return [value]
  return []
}

export async function POST(request) {
  const profile = await getChatProfile(request)
  if (!profile) return chatUnauthorized()
  const body = await readJson(request)
  const all = body.all === true || body.documentIds === "all"
  const documentIds = stringList(body.documentIds)
  const profileIds = [...new Set(stringList(body.profileIds).filter((id) => id !== profile.id))]
  const mode = body.mode === "replace" ? "replace" : "add"

  if (!profileIds.length) return chatError("Choose at least one person", 400)
  if (!all && !documentIds.length) return chatError("Choose at least one document", 400)
  if (!all && documentIds.some((id) => !mongoose.isValidObjectId(id))) return chatError("Invalid document selection", 400)
  if (profileIds.some((id) => !mongoose.isValidObjectId(id))) return chatError("Invalid person selection", 400)

  try {
    await connectToDatabase()
    const documents = await ChatFile.find(
      all
        ? { scope: "case", uploadedBy: profile.id }
        : { scope: "case", uploadedBy: profile.id, _id: { $in: documentIds } }
    ).lean()
    if (!all && documents.length !== new Set(documentIds).size) return chatError("Document not found", 404)

    const validPeople = []
    for (const peerId of profileIds) {
      const conversation = await ChatConversation.exists({ participants: { $all: [profile.id, peerId] } })
      if (conversation) validPeople.push(peerId)
    }
    if (!validPeople.length) return chatError("No selected person is in your messages", 400)

    const batchId = new mongoose.Types.ObjectId().toString()
    const sharedAt = new Date()
    for (const document of documents) {
      const shared = (document.sharedWith || []).map(String)
      const next = mode === "replace" ? validPeople : [...new Set([...shared, ...validPeople])]
      await ChatFile.updateOne(
        { _id: document._id },
        {
          $set: { sharedWith: next, sharedBy: profile.id, sharedAt, shareBatchId: batchId },
          $push: { shareEvents: { batchId, sharedAt, sharedBy: profile.id, sharedWith: validPeople } },
        }
      )
    }
    return Response.json({ updated: documents.length, profileIds: validPeople, batchId })
  } catch (error) {
    return databaseUnavailable(error)
  }
}
