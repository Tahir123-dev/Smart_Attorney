import { getChatProfile } from "../../../../lib/chat-auth"
import { connectToDatabase } from "../../../../lib/db"
import { normalizeEmail } from "../../../../lib/otp.js"
import { isObjectId, listAppointments, professionalName } from "../../../../lib/appointment-service"
import Case, { toCaseItem } from "../../../../models/Case"
import DiaryEntry, { toDiaryEntryItem } from "../../../../models/DiaryEntry"
import ChatConversation from "../../../../models/ChatConversation"
import ChatMessage from "../../../../models/ChatMessage"
import ChatFile from "../../../../models/ChatFile"
import User from "../../../../models/User"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const CLOSED_STATUSES = new Set(["closed", "cancelled", "resolved", "completed"])

function text(value, max = 240) {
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

function previewFor(message, conversation, fileMap) {
  const direct = text(message?.bodyPreview || message?.body, 240)
  if (direct) return direct
  const names = (message?.attachmentIds || [])
    .map((id) => fileMap.get(String(id))?.fileName)
    .filter(Boolean)
  if (names.length) return text(names.join(", "), 240)
  return text(conversation.lastMessagePreview, 240)
}

export async function GET(request) {
  const profile = await getChatProfile(request)
  if (!profile) return Response.json({ error: "Unauthorized" }, { status: 401 })

  try {
    await connectToDatabase()
    const clientEmails = [text(profile.email, 200), normalizeEmail(profile.email)].filter(Boolean)
    const [caseRecords, conversations, appointments, noteRecords] = await Promise.all([
      Case.find({ $or: [{ clientId: profile.id }, { lawyerId: profile.id }] })
        .sort({ openedAt: -1 })
        .limit(200)
        .lean(),
      ChatConversation.find({ participants: profile.id, kind: "p2p" })
        .sort({ lastMessageAt: -1 })
        .limit(20)
        .lean(),
      listAppointments(profile.id),
      DiaryEntry.find({
        visibleToClient: true,
        $or: [{ clientId: profile.id }, { clientEmail: { $in: clientEmails.length ? clientEmails : [""] } }],
      })
        .sort({ createdAt: -1 })
        .limit(100)
        .lean(),
    ])

    const ids = [
      ...new Set([
        ...caseRecords.map((record) => String(record.lawyerId || "")),
        ...noteRecords.map((record) => String(record.lawyerId || "")),
        ...conversations.map((conversation) => peerId(conversation, profile.id)),
      ]),
    ].filter(isObjectId)
    const users = ids.length ? await User.find({ _id: { $in: ids } }).lean() : []
    const userMap = new Map(users.map((user) => [user._id.toString(), user]))

    const cases = caseRecords.map((record) =>
      toCaseItem(record, professionalName(userMap.get(String(record.lawyerId))) || text(record.lawyerName))
    )

    const notes = noteRecords.map((record) => {
      const note = toDiaryEntryItem(record)
      return {
        id: note.id,
        title: note.title,
        details: note.details,
        matter: note.matter,
        type: note.type,
        status: note.status,
        date: note.date,
        dueAt: note.dueAt,
        createdAt: note.createdAt,
        lawyerName: professionalName(userMap.get(note.lawyerId)) || text(record.lawyerName),
      }
    })

    const conversationIds = conversations.map((conversation) => conversation._id)
    const [unreadRows, latestRows] = conversationIds.length
      ? await Promise.all([
          ChatMessage.aggregate([
            {
              $match: {
                conversationId: { $in: conversationIds },
                senderId: { $ne: profile.id },
                readAt: null,
                "deletedFor.profileId": { $ne: profile.id },
              },
            },
            { $group: { _id: "$conversationId", count: { $sum: 1 } } },
          ]),
          ChatMessage.aggregate([
            { $match: { conversationId: { $in: conversationIds }, "deletedFor.profileId": { $ne: profile.id } } },
            { $sort: { sentAt: -1 } },
            { $group: { _id: "$conversationId", message: { $first: "$$ROOT" } } },
          ]),
        ])
      : [[], []]

    const unreadMap = new Map(unreadRows.map((row) => [String(row._id), Number(row.count) || 0]))
    const latestMap = new Map(latestRows.map((row) => [String(row._id), row.message]))

    const attachmentIds = [
      ...new Set(latestRows.flatMap((row) => (row.message?.attachmentIds || []).map(String))),
    ].filter(isObjectId)
    const files = attachmentIds.length ? await ChatFile.find({ _id: { $in: attachmentIds } }).lean() : []
    const fileMap = new Map(files.map((file) => [file._id.toString(), file]))

    const recentMessages = conversations.map((conversation) => {
      const id = conversation._id.toString()
      const peer = userMap.get(peerId(conversation, profile.id))
      const peerName = professionalName(peer) || text(conversation.title)
      return {
        id,
        peerId: peer?._id?.toString?.() || peerId(conversation, profile.id),
        peerName,
        preview: previewFor(latestMap.get(id), conversation, fileMap),
        lastMessageAt: isoDate(conversation.lastMessageAt),
        unreadCount: unreadMap.get(id) || 0,
        initials: initials(peerName),
      }
    })

    const unreadMessages = recentMessages.reduce((total, message) => total + message.unreadCount, 0)
    const activeCases = caseRecords.filter(
      (record) =>
        String(record.clientId) === String(profile.id) && !CLOSED_STATUSES.has(text(record.status, 40).toLowerCase())
    ).length
    const now = Date.now()
    const nextAppointment =
      appointments.find(
        (appointment) =>
          appointment.status === "scheduled" &&
          appointment.start &&
          new Date(appointment.start).getTime() >= now
      )?.start || null

    return Response.json(
      {
        stats: {
          activeCases,
          nextAppointment,
          unreadMessages,
          balanceDue: null,
        },
        cases,
        appointments,
        notes,
        recentMessages,
      },
      { headers: { "Cache-Control": "no-store" } }
    )
  } catch {
    return Response.json({ error: "Unable to load dashboard data" }, { status: 500 })
  }
}
