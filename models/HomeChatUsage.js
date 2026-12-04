import mongoose from "mongoose"

const HomeChatUsageSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, index: true },
    visitorHash: { type: String, required: true, index: true },
    day: { type: String, required: true, index: true },
    count: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true }
)

export default mongoose.models.HomeChatUsage || mongoose.model("HomeChatUsage", HomeChatUsageSchema)
