import mongoose from "mongoose"

const ChatNotificationSchema = new mongoose.Schema(
  {
    profileId: { type: String, required: true, index: true },
    conversationId: { type: mongoose.Schema.Types.ObjectId, ref: "ChatConversation", default: null },
    type: { type: String, enum: ["message", "read", "system"], default: "message" },
    title: { type: String, default: "New message" },
    body: { type: String, default: "" },
    linkUrl: { type: String, default: "#messages" },
    readAt: { type: Date, default: null },
  },
  { timestamps: true }
)

ChatNotificationSchema.index({ profileId: 1, readAt: 1, createdAt: -1 })

export default mongoose.models.ChatNotification || mongoose.model("ChatNotification", ChatNotificationSchema)
