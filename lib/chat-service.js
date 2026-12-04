import { randomUUID } from "node:crypto"
import mongoose from "mongoose"
import { connectToDatabase } from "./db"
import ChatConversation from "../models/ChatConversation"
import ChatMessage from "../models/ChatMessage"
import ChatFile from "../models/ChatFile"
import ChatNotification from "../models/ChatNotification"
import { chatChannels, publishChat } from "./chat-events"
import { deleteObject, putText, readStoredText } from "./telegram-storage"
import { invalidateConversationCache } from "./chat-cache"
import { scheduleChatArchive } from "./chat-archive"

export function serializeConversation(conversation, profileId) {
  const cleared = Boolean(conversation.clearedFor?.some((entry) => entry.profileId === profileId))
  return {
    id: conversation._id?.toString?.() || String(conversation.id),
    kind: conversation.kind || "p2p",
    title: conversation.title || "Conversation",
    peerId: (conversation.participants || []).find((id) => id !== profileId) || "",
    lastMessagePreview: conversation.lastMessagePreview || "",
    lastMessageAt: conversation.lastMessageAt || conversation.createdAt || null,
    unreadCount: conversation.unreadCount || 0,
    cleared,
  }
}

export function serializeFile(file) {
  return {
    id: file._id?.toString?.() || String(file.id),
    name: file.fileName || "file",
    type: file.fileType || "application/octet-stream",
    size: file.fileSize || 0,
    purpose: file.purpose || "attachment",
    url: `/api/chat/files/${file._id || file.id}`,
  }
}

export async function serializeMessage(message, profileId) {
  let text = message.body || ""
  if (!text && message.bodyStored && message.storageObjectId) {
    const stored = await readStoredText(
      message.storageObjectId,
      message.storageObjectId,
      message.storageProvider || "local"
    ).catch(() => "")
    text = stored || message.bodyPreview || ""
  }

  const attachmentIds = message.attachmentIds || []
  const files = attachmentIds.length
    ? await ChatFile.find({ _id: { $in: attachmentIds } }).lean()
    : []

  return {
    id: message._id.toString(),
    conversationId: message.conversationId.toString(),
    senderId: message.senderId,
    senderRole: message.senderRole,
    senderName: message.senderName || (message.senderRole === "ai" ? "Legal AI" : "Participant"),
    text,
    preview: message.bodyPreview || text.slice(0, 180),
    messageType: message.messageType || "text",
    status: message.status || "sent",
    sentAt: message.sentAt || message.createdAt,
    readAt: message.readAt || null,
    recordedAt: message.recordedAt || null,
    failureReason: message.failureReason || "",
    mine: message.senderId === profileId,
    attachments: files.map(serializeFile),
  }
}

async function conversationTitle(kind, profile, peer) {
  if (kind === "ai") return "Legal AI assistant"
  if (profile.role === "lawyer") return peer?.name || "Client"
  return peer?.name || "Counsel"
}

export async function ensureConversation(profile, peer, kind = "p2p") {
  await connectToDatabase()
  const participants = kind === "ai"
    ? [profile.id, "ai-assistant"]
    : [...new Set([profile.id, peer?.id].filter(Boolean))]
  const ordered = [...participants].sort()
  const key = kind === "ai" ? `ai:${profile.id}` : `p2p:${ordered.join(":")}`
  const clientId = kind === "ai"
    ? profile.id
    : participants.find((id) => id === peer?.id && peer?.role === "client") || profile.id
  const lawyerId = kind === "ai"
    ? "ai-assistant"
    : participants.find((id) => id !== clientId) || "demo-lawyer"

  let conversation = await ChatConversation.findOne({ key })
  if (!conversation) {
    conversation = await ChatConversation.create({
      key,
      kind,
      clientId,
      lawyerId,
      participants,
      title: await conversationTitle(kind, profile, peer),
    })
  } else if (participants.some((id) => !conversation.participants.includes(id))) {
    conversation.participants = [...new Set([...conversation.participants, ...participants])]
    await conversation.save()
  }

  return serializeConversation(conversation, profile.id)
}

export async function findConversation(conversationId, profileId) {
  if (!mongoose.isValidObjectId(conversationId)) return null
  await connectToDatabase()
  const conversation = await ChatConversation.findOne({ _id: conversationId })
  if (!conversation || !conversation.participants.includes(profileId)) return null
  return conversation
}

export async function listConversations(profileId) {
  await connectToDatabase()
  const conversations = await ChatConversation.find({ participants: profileId })
    .sort({ lastMessageAt: -1 })
    .limit(50)
    .lean()

  return Promise.all(
    conversations.map(async (conversation) => {
      const unreadCount = await ChatMessage.countDocuments({
        conversationId: conversation._id,
        senderId: { $ne: profileId },
        readAt: null,
      })
      return serializeConversation({ ...conversation, unreadCount }, profileId)
    })
  )
}

function peerIdFor(conversation, profileId) {
  return (conversation.participants || []).find((id) => id !== profileId) || ""
}

export async function createNotification(conversation, sender, recipientId, message) {
  if (recipientId === "ai-assistant" || recipientId === sender.id) return
  await ChatNotification.create({
    profileId: recipientId,
    conversationId: conversation._id,
    type: "message",
    title: sender.name || "New message",
    body: message.preview || message.text || "Sent an attachment",
    linkUrl: conversation.kind === "ai" ? "#chat" : "#messages",
  })
  publishChat(chatChannels.user(recipientId), "notification", {
    conversationId: conversation._id.toString(),
    title: sender.name || "New message",
    body: message.preview || message.text || "Sent an attachment",
  })
}

export async function createMessage({
  conversation,
  profile,
  text = "",
  attachmentIds = [],
  clientMessageId,
  messageType,
  senderRole,
  senderId,
  senderName,
  recordedAt,
  metadata = {},
}) {
  await connectToDatabase()
  const idempotencyKey = clientMessageId || randomUUID()
  const existing = await ChatMessage.findOne({
    conversationId: conversation._id,
    clientMessageId: idempotencyKey,
  }).lean()
  if (existing) {
    return { message: await serializeMessage(existing, profile.id), created: false }
  }

  const rawText = String(text || "")
  let body = rawText
  let bodyStored = false
  let storageObjectId = ""
  let storageProvider = "local"
  let telegramMessageIds = []

  try {
    const stored = await putText({
      text: rawText,
      storageKey: `text-${idempotencyKey}.txt`,
    })
    if (stored?.objectId) {
      bodyStored = true
      storageObjectId = stored.objectId
      storageProvider = stored.provider || "local"
      telegramMessageIds = stored.messageId ? [stored.messageId] : []
    }
  } catch {
    bodyStored = false
  }

  const role = senderRole || (conversation.kind === "ai" ? "client" : profile.role === "lawyer" ? "lawyer" : "client")
  const message = await ChatMessage.create({
    conversationId: conversation._id,
    senderId: senderId || profile.id,
    senderRole: role,
    senderName: senderName || profile.name || "",
    clientMessageId: idempotencyKey,
    messageType: messageType || (attachmentIds.length ? "file" : "text"),
    body,
    bodyPreview: rawText.slice(0, 240),
    bodyStored,
    storageObjectId,
    storageProvider,
    telegramMessageIds,
    status: "sent",
    sentAt: new Date(),
    attachmentIds,
    recordedAt: recordedAt ? new Date(recordedAt) : null,
    metadata,
  })

  await ChatConversation.updateOne(
    { _id: conversation._id },
    {
      $set: {
        lastMessageAt: message.sentAt,
        lastMessagePreview: message.bodyPreview || (attachmentIds.length ? "Attachment" : "Message"),
        lastMessageSenderId: message.senderId,
      },
    }
  )

  const dto = await serializeMessage(message, profile.id)
  publishChat(chatChannels.conversation(conversation._id.toString()), "message_new", dto)
  if (conversation.kind === "p2p") {
    await createNotification(conversation, profile, peerIdFor(conversation, profile.id), dto)
  }
  void invalidateConversationCache(conversation._id.toString()).catch(() => {})
  scheduleChatArchive(conversation._id.toString(), dto)

  return { message: dto, created: true }
}

export async function markConversationRead(conversationId, profileId) {
  await connectToDatabase()
  const result = await ChatMessage.updateMany(
    { conversationId, senderId: { $ne: profileId }, readAt: null },
    { $set: { readAt: new Date(), status: "read" } }
  )
  if (result.modifiedCount) {
    publishChat(chatChannels.conversation(conversationId), "message_read", {
      by: profileId,
      at: new Date().toISOString(),
      count: result.modifiedCount,
    })
    void invalidateConversationCache(conversationId).catch(() => {})
  }
  return result.modifiedCount
}

export async function removeMessages(conversationId, ids, profileId) {
  await connectToDatabase()
  const messages = await ChatMessage.find({ _id: { $in: ids }, conversationId }).lean()
  if (!messages.length) return []

  const fileIds = messages.flatMap((message) => message.attachmentIds || [])
  const files = fileIds.length ? await ChatFile.find({ _id: { $in: fileIds } }).lean() : []

  for (const message of messages) {
    if (message.bodyStored && message.storageObjectId) {
      await deleteObject(
        { objectId: message.storageObjectId, storagePath: message.storageObjectId, storageProvider: message.storageProvider || "local" },
        message.telegramMessageIds?.[0]
      ).catch(() => {})
    }
  }

  for (const file of files) {
    await deleteObject(
      { objectId: file.objectId, storagePath: file.storagePath, storageProvider: file.storageProvider },
      null
    ).catch(() => {})
  }

  await ChatFile.deleteMany({ _id: { $in: fileIds } })
  await ChatMessage.deleteMany({ _id: { $in: messages.map((message) => message._id) }, conversationId })
  void invalidateConversationCache(conversationId).catch(() => {})
  const removedIds = messages.map((message) => message._id.toString())
  publishChat(chatChannels.conversation(conversationId), "messages_deleted", { ids: removedIds, by: profileId })
  return removedIds
}

export async function clearConversation(conversation, profileId) {
  await connectToDatabase()
  if (!conversation.clearedFor?.some((entry) => entry.profileId === profileId)) {
    conversation.clearedFor = [...(conversation.clearedFor || []), { profileId, at: new Date() }]
    await conversation.save()
  }
  void invalidateConversationCache(conversation._id.toString()).catch(() => {})
  publishChat(chatChannels.conversation(conversation._id.toString()), "chat_cleared", { profileId })
}

export async function listNotifications(profileId) {
  await connectToDatabase()
  const [notifications, unreadCount] = await Promise.all([
    ChatNotification.find({ profileId }).sort({ createdAt: -1 }).limit(50).lean(),
    ChatNotification.countDocuments({ profileId, readAt: null }),
  ])
  return {
    unreadCount,
    notifications: notifications.map((item) => ({
      id: item._id.toString(),
      type: item.type,
      title: item.title,
      body: item.body,
      linkUrl: item.linkUrl,
      readAt: item.readAt || null,
      createdAt: item.createdAt,
    })),
  }
}

export async function markNotificationsRead(profileId, ids = []) {
  await connectToDatabase()
  const filter = { profileId, readAt: null }
  if (ids.length) filter._id = { $in: ids }
  const result = await ChatNotification.updateMany(filter, { $set: { readAt: new Date() } })
  return result.modifiedCount
}
