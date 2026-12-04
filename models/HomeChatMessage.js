import mongoose from "mongoose"

const HomeChatMessageSchema = new mongoose.Schema(
  {
    visitorHash: { type: String, required: true, index: true },
    role: { type: String, enum: ["user", "assistant"], required: true },
    text: { type: String, required: true },
    model: { type: String, default: "" },
    usedAI: { type: Boolean, default: false },
  },
  { timestamps: true }
)

HomeChatMessageSchema.index({ visitorHash: 1, createdAt: 1 })

export default mongoose.models.HomeChatMessage || mongoose.model("HomeChatMessage", HomeChatMessageSchema)
