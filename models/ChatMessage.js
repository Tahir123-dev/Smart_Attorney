import mongoose from "mongoose"

const ChatMessageSchema = new mongoose.Schema(
  {
    conversationId: { type: mongoose.Schema.Types.ObjectId, ref: "ChatConversation", required: true, index: true },
    senderId: { type: String, required: true, index: true },
    senderRole: { type: String, enum: ["client", "lawyer", "ai", "system"], required: true },
    senderName: { type: String, default: "" },
    clientMessageId: { type: String, default: null },
    messageType: { type: String, enum: ["text", "file", "audio", "video", "image", "system"], default: "text" },
    body: { type: String, default: "" },
    bodyPreview: { type: String, default: "" },
    bodyStored: { type: Boolean, default: false },
    storageObjectId: { type: String, default: "" },
    storageProvider: { type: String, enum: ["telegram", "local"], default: "local" },
    status: { type: String, enum: ["sending", "sent", "read", "failed"], default: "sent" },
    sentAt: { type: Date, default: Date.now, index: true },
    deliveredAt: { type: Date, default: null },
    readAt: { type: Date, default: null },
    failedAt: { type: Date, default: null },
    failureReason: { type: String, default: "" },
    attachmentIds: { type: [mongoose.Schema.Types.ObjectId], ref: "ChatFile", default: [] },
    telegramMessageIds: { type: [Number], default: [] },
    recordedAt: { type: Date, default: null },
    deletedFor: {
      type: [
        {
          profileId: { type: String, required: true },
          at: { type: Date, default: Date.now },
        },
      ],
      default: [],
    },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
)

ChatMessageSchema.index({ conversationId: 1, sentAt: -1 })
ChatMessageSchema.index({ conversationId: 1, clientMessageId: 1 }, { unique: true, sparse: true })

export default mongoose.models.ChatMessage || mongoose.model("ChatMessage", ChatMessageSchema)
