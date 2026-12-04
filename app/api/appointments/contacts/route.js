import { getChatProfile } from "../../../../lib/chat-auth"
import { isObjectId, professionalImage } from "../../../../lib/appointment-service"
import { connectToDatabase } from "../../../../lib/db"
import ChatConversation from "../../../../models/ChatConversation"
import User from "../../../../models/User"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

function text(value, max = 200) {
  return typeof value === "string" || typeof value === "number" ? String(value).trim().slice(0, max) : ""
}

function isoDate(value) {
  const date = value ? new Date(value) : null
  return date && Number.isFinite(date.getTime()) ? date.toISOString() : null
}

function initials(name) {
  return name
    .replace(/&/g, "")
    .split(" ")
    .filter(Boolean)
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase()
}

function peerId(conversation, profileId) {
  return (conversation.participants || []).map(String).find((id) => id !== String(profileId)) || ""
}

export async function GET(request) {
  const profile = await getChatProfile(request)
  if (!profile) return Response.json({ error: "Unauthorized" }, { status: 401 })

  try {
    await connectToDatabase()
    const conversations = await ChatConversation.find({ participants: profile.id, kind: "p2p" })
      .sort({ lastMessageAt: -1 })
      .limit(100)
      .lean()

    const ids = [...new Set(conversations.map((conversation) => peerId(conversation, profile.id)).filter(isObjectId))]
    const users = ids.length ? await User.find({ _id: { $in: ids } }).lean() : []
    const expectedRoles = profile.role === "client" ? ["lawyer", "firm"] : ["user", "client"]

    const contacts = users
      .filter((user) => expectedRoles.includes(user.role))
      .filter((user) => profile.role !== "client" || user.approvalStatus === "approved")
      .map((user) => {
        const id = user._id.toString()
        const conversation = conversations.find((item) => peerId(item, profile.id) === id)
        const profileData = user.profile || {}
        const name = text(user.name) || text(profileData.fullname) || text(profileData.firmname) || text(user.email)
        const role = user.role === "firm" ? "Firm" : user.role === "lawyer" ? "Lawyer" : "Client"
        return {
          id,
          name,
          role,
          image: professionalImage(user),
          firmName: text(profileData.firmName || profileData.firmname),
          lastMessageAt: isoDate(conversation?.lastMessageAt),
          initials: initials(name),
        }
      })
      .sort((a, b) => String(b.lastMessageAt || "").localeCompare(String(a.lastMessageAt || "")))

    return Response.json({ contacts }, { headers: { "Cache-Control": "no-store" } })
  } catch {
    return Response.json({ error: "Unable to load contacts" }, { status: 500 })
  }
}
