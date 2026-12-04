import mongoose from "mongoose";
import { connectToDatabase } from "./db";
import ChatArchive from "../models/ChatArchive";
import { readStoredText, uploadObject } from "./telegram-storage";

const queues = globalThis.__smartAttorneyChatArchiveQueues || (globalThis.__smartAttorneyChatArchiveQueues = new Map());
const ARCHIVE_DELAY = 15_000;
const MAX_ARCHIVES = 40;

function messageTime(message) {
  const value = new Date(message?.sentAt || message?.createdAt || "").getTime();
  return Number.isFinite(value) ? value : 0;
}

function normalizeAttachment(attachment) {
  return {
    id: String(attachment?.id || ""),
    name: String(attachment?.name || "Attachment"),
    url: String(attachment?.url || ""),
    type: String(attachment?.type || attachment?.mime || ""),
    size: Number(attachment?.size) || 0,
  };
}

function normalizeMessage(message) {
  return {
    id: String(message?.id || ""),
    conversationId: String(message?.conversationId || ""),
    senderId: String(message?.senderId || ""),
    senderRole: String(message?.senderRole || "client"),
    senderName: String(message?.senderName || ""),
    text: String(message?.text || ""),
    preview: String(message?.preview || message?.text || "").slice(0, 240),
    messageType: String(message?.messageType || "text"),
    status: String(message?.status || "sent"),
    sentAt: new Date(message?.sentAt || message?.createdAt || Date.now()).toISOString(),
    readAt: message?.readAt || null,
    recordedAt: message?.recordedAt || null,
    failureReason: String(message?.failureReason || ""),
    attachments: (Array.isArray(message?.attachments) ? message.attachments : []).map(normalizeAttachment),
  };
}

function dedupeMessages(messages) {
  const byId = new Map();
  messages.forEach((message) => {
    if (message.id) byId.set(message.id, message);
  });
  return [...byId.values()].sort((left, right) => messageTime(left) - messageTime(right));
}

async function flushArchive(conversationId, queue) {
  const messages = [...queue.pending.values()];
  queue.pending = new Map();
  if (!messages.length) return;
  await archiveChatMessages(conversationId, messages).catch(() => {});
}

export async function archiveChatMessages(conversationId, messages) {
  const normalized = dedupeMessages((Array.isArray(messages) ? messages : []).map(normalizeMessage));
  if (!normalized.length || !mongoose.isValidObjectId(String(conversationId))) return null;
  const first = normalized[0];
  const last = normalized[normalized.length - 1];
  const key = `${conversationId}:${last.id}`;
  await connectToDatabase();
  const existing = await ChatArchive.findOne({ key }).select("_id").lean();
  if (existing) return existing;

  const payload = { conversationId: String(conversationId), messages: normalized };
  const buffer = Buffer.from(JSON.stringify(payload), "utf8");
  const stored = await uploadObject({
    storageKey: `chat-archive-${conversationId}-${last.id}.json`,
    buffer,
    contentType: "application/json",
    fileName: `chat-archive-${conversationId}.json`,
  });
  const archive = await ChatArchive.create({
    key,
    conversationId,
    provider: stored.provider || "local",
    objectId: stored.objectId || "",
    messageId: stored.messageId || null,
    messageCount: normalized.length,
    byteSize: buffer.length,
    from: new Date(first.sentAt),
    to: new Date(last.sentAt),
    archivedAt: new Date(),
  });
  return archive;
}

export function scheduleChatArchive(conversationId, messages) {
  const key = String(conversationId || "");
  if (!key) return;
  let queue = queues.get(key);
  if (!queue) {
    queue = { pending: new Map(), timer: null };
    queues.set(key, queue);
  }
  (Array.isArray(messages) ? messages : [messages]).forEach((message) => {
    const normalized = normalizeMessage(message);
    if (normalized.id) queue.pending.set(normalized.id, normalized);
  });
  if (queue.timer) clearTimeout(queue.timer);
  queue.timer = setTimeout(() => {
    queue.timer = null;
    void flushArchive(key, queue);
  }, ARCHIVE_DELAY);
  queue.timer?.unref?.();
}

export async function getArchivedMessages(conversationId, before, profileId, limit = 100) {
  const beforeTime = new Date(before).getTime();
  if (!Number.isFinite(beforeTime) || !mongoose.isValidObjectId(String(conversationId))) return [];
  await connectToDatabase();
  const archives = await ChatArchive.find({ conversationId })
    .sort({ archivedAt: -1 })
    .limit(MAX_ARCHIVES)
    .lean();
  if (!archives.length) return [];

  const chunks = await Promise.all(archives.map(async (archive) => {
    const text = await readStoredText(archive.objectId, archive.objectId, archive.provider).catch(() => "");
    if (!text) return [];
    try {
      const parsed = JSON.parse(text);
      return Array.isArray(parsed?.messages) ? parsed.messages : Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }));

  const profile = String(profileId || "");
  return dedupeMessages(chunks.flat().filter((message) => messageTime(message) < beforeTime))
    .map((message) => ({ ...message, mine: message.senderId === profile }))
    .slice(-Math.max(1, Math.min(200, Number(limit) || 100)));
}
