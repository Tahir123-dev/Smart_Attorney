import { unlink } from "node:fs/promises"
import path from "node:path"
import { connectToDatabase } from "./db"
import { normalizeEmail } from "./otp"
import { deleteObject } from "./telegram-storage"
import { invalidateConversationCache, invalidateUserCache } from "./chat-cache"
import { chatChannels, closeChatChannels } from "./chat-events"
import User from "../models/User"
import OtpCode from "../models/OtpCode"
import Inquiry from "../models/Inquiry"
import Quote from "../models/Quote"
import Case from "../models/Case"
import DiaryEntry from "../models/DiaryEntry"
import Appointment from "../models/Appointment"
import Payment from "../models/Payment"
import EmailMessage from "../models/EmailMessage"
import ChatConversation from "../models/ChatConversation"
import ChatMessage from "../models/ChatMessage"
import ChatFile from "../models/ChatFile"
import ChatNotification from "../models/ChatNotification"
import ChatArchive from "../models/ChatArchive"

function escapeRegExp(value) {
  return String(value || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

function emailQuery(email) {
  return new RegExp(`^${escapeRegExp(email)}$`, "i")
}

function byFields(fields, value) {
  return fields.map((field) => ({ [field]: value }))
}

async function removeWhere(Model, filter) {
  await Model.collection.deleteMany(filter)
}

export async function deleteUserCascade(email) {
  const normalizedEmail = normalizeEmail(email)
  await connectToDatabase()

  const user = await User.findOne({ email: normalizedEmail }).lean()
  if (!user) return false

  const id = String(user._id?.toString?.() || "")
  const emailPattern = emailQuery(normalizedEmail)
  const conversations = id
    ? await ChatConversation.find({ $or: byFields(["clientId", "lawyerId", "participants"], id) }).select("_id").lean()
    : []
  const conversationIds = conversations.map((item) => item._id)
  const files = await ChatFile.find({
    $or: [
      ...(conversationIds.length ? [{ conversationId: { $in: conversationIds } }] : []),
      ...byFields(["uploadedBy", "sharedWith", "sharedBy"], id),
    ],
  }).lean()
  const archives = conversationIds.length ? await ChatArchive.find({ conversationId: { $in: conversationIds } }).lean() : []

  for (const file of files) {
    await deleteObject(file, file.telegramMessageId).catch(() => {})
  }
  for (const archive of archives) {
    await deleteObject(
      { storageProvider: archive.provider, objectId: archive.objectId, storagePath: archive.objectId },
      archive.messageId || undefined
    ).catch(() => {})
  }

  if (id) {
    await removeWhere(ChatNotification, { profileId: id })
    await removeWhere(ChatMessage, { $or: [{ senderId: id }, ...(conversationIds.length ? [{ conversationId: { $in: conversationIds } }] : [])] })
    await removeWhere(ChatFile, {
      $or: [
        ...byFields(["uploadedBy", "sharedWith", "sharedBy"], id),
        ...(conversationIds.length ? [{ conversationId: { $in: conversationIds } }] : []),
      ],
    })
    await removeWhere(ChatArchive, { conversationId: { $in: conversationIds } })
    await removeWhere(ChatConversation, { $or: byFields(["clientId", "lawyerId", "participants"], id) })
  }

  await removeWhere(Inquiry, {
    $or: [
      ...byFields(["clientId", "recipientId", "assignedTo"], id),
      ...byFields(["email", "assignedEmail", "recipientEmail"], emailPattern),
    ],
  })
  await removeWhere(Quote, {
    $or: [...byFields(["lawyerId", "recipientId"], id), { recipientEmail: emailPattern }],
  })
  await removeWhere(Case, { $or: byFields(["clientId", "lawyerId"], id) })
  await removeWhere(DiaryEntry, {
    $or: [...byFields(["lawyerId", "clientId"], id), { clientEmail: emailPattern }],
  })
  await removeWhere(Appointment, { $or: byFields(["clientId", "lawyerId"], id) })
  await removeWhere(Payment, { lawyerId: id })
  await removeWhere(EmailMessage, {
    $or: [...byFields(["clientId"], id), { from: emailPattern }, { to: emailPattern }],
  })
  await removeWhere(OtpCode, { email: emailPattern })
  await removeWhere(User, { _id: user._id })

  const image = String(user.image || "")
  if (image.startsWith("/assets/profile/")) {
    await unlink(path.join(process.cwd(), "public", "assets", "profile", path.basename(image))).catch(() => {})
  }

  await invalidateUserCache(id)
  await invalidateUserCache(normalizedEmail)
  for (const conversationId of conversationIds) {
    await invalidateConversationCache(conversationId).catch(() => {})
  }
  closeChatChannels([
    chatChannels.user(id),
    chatChannels.user(normalizedEmail),
    ...conversationIds.map((conversationId) => chatChannels.conversation(conversationId)),
  ])

  return true
}
