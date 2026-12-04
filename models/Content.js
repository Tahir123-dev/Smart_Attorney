import mongoose from "mongoose"

const ContentSchema = new mongoose.Schema(
  {
    kind: { type: String, required: true, enum: ["guide", "law", "term", "post"], index: true },
    title: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    summary: { type: String, default: "" },
    body: { type: String, default: "" },
    category: { type: String, default: "" },
    icon: { type: String, default: "" },
    bannerImage: { type: String, default: "" },
    author: { type: String, default: "Editorial" },
    status: { type: String, enum: ["draft", "published"], default: "draft", index: true },
    order: { type: Number, default: 0 },
    publishedAt: { type: Date, default: null },
  },
  { timestamps: true }
)

ContentSchema.index({ kind: 1, status: 1, order: 1 })

export default mongoose.models.Content || mongoose.model("Content", ContentSchema)
