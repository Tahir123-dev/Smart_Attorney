import mongoose from "mongoose"

const AiUsageSchema = new mongoose.Schema(
  {
    userKey: { type: String, required: true, index: true },
    email: { type: String, default: "", trim: true },
    label: { type: String, default: "", trim: true },
    ip: { type: String, default: "", trim: true },
    surface: { type: String, default: "dashboard", index: true },
    model: { type: String, default: "", trim: true },
    messages: { type: Number, default: 1 },
    inputTokens: { type: Number, default: 0 },
    outputTokens: { type: Number, default: 0 },
    totalTokens: { type: Number, default: 0 },
    success: { type: Boolean, default: true },
    error: { type: String, default: "", trim: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
)

AiUsageSchema.index({ createdAt: -1 })
AiUsageSchema.index({ email: 1, createdAt: -1 })
AiUsageSchema.index({ ip: 1, createdAt: -1 })

export default mongoose.models.AiUsage || mongoose.model("AiUsage", AiUsageSchema)
