import mongoose from "mongoose"

const ChatConversationSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, index: true },
    kind: { type: String, enum: ["p2p", "ai"], default: "p2p" },
    clientId: { type: String, required: true, index: true },
    lawyerId: { type: String, required: true, index: true },
    participants: { type: [String], default: [] },
    title: { type: String, default: "" },
    lastMessageAt: { type: Date, default: Date.now, index: true },
    lastMessagePreview: { type: String, default: "" },
    lastMessageSenderId: { type: String, default: "" },
    clearedFor: {
      type: [
        {
          profileId: { type: String, required: true },
          at: { type: Date, default: Date.now },
        },
      ],
      default: [],
    },
  },
  { timestamps: true }
)

ChatConversationSchema.index({ participants: 1, lastMessageAt: -1 })

export default mongoose.models.ChatConversation || mongoose.model("ChatConversation", ChatConversationSchema)
