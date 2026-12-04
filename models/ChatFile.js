import mongoose from "mongoose"

const ShareEventSchema = new mongoose.Schema(
  {
    batchId: { type: String, default: "" },
    sharedAt: { type: Date, default: Date.now },
    sharedBy: { type: String, default: "" },
    sharedWith: { type: [String], default: [] },
  },
  { _id: false }
)

const ChatFileSchema = new mongoose.Schema(
  {
    conversationId: { type: mongoose.Schema.Types.ObjectId, ref: "ChatConversation", default: null, index: true },
    uploadedBy: { type: String, required: true, index: true },
    purpose: { type: String, enum: ["attachment", "audio", "media", "document"], default: "attachment" },
    scope: { type: String, enum: ["chat", "case"], default: "chat", index: true },
    sharedWith: { type: [String], default: [], index: true },
    sharedBy: { type: String, default: "", index: true },
    sharedAt: { type: Date, default: null, index: true },
    shareBatchId: { type: String, default: "", index: true },
    shareEvents: { type: [ShareEventSchema], default: [] },
    fileName: { type: String, default: "file" },
    fileType: { type: String, default: "application/octet-stream" },
    fileSize: { type: Number, default: 0 },
    storageProvider: { type: String, enum: ["telegram", "local"], required: true },
    objectId: { type: String, default: "" },
    telegramMessageId: { type: Number, default: null },
    storagePath: { type: String, default: "" },
    textContent: { type: String, default: "" },
  },
  { timestamps: true }
)

ChatFileSchema.index({ conversationId: 1, createdAt: -1 })
ChatFileSchema.index({ scope: 1, uploadedBy: 1, createdAt: -1 })

export default mongoose.models.ChatFile || mongoose.model("ChatFile", ChatFileSchema)
