import mongoose from "mongoose";

const ChatArchiveSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, index: true },
    conversationId: { type: mongoose.Schema.Types.ObjectId, ref: "ChatConversation", required: true, index: true },
    provider: { type: String, enum: ["telegram", "local"], required: true },
    objectId: { type: String, default: "" },
    messageId: { type: Number, default: null },
    messageCount: { type: Number, default: 0 },
    byteSize: { type: Number, default: 0 },
    from: { type: Date, default: null },
    to: { type: Date, default: null },
    archivedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

ChatArchiveSchema.index({ conversationId: 1, archivedAt: -1 });

export default mongoose.models.ChatArchive || mongoose.model("ChatArchive", ChatArchiveSchema);
