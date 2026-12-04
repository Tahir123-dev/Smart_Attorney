import mongoose from "mongoose"

const EmailMessageSchema = new mongoose.Schema(
  {
    direction: { type: String, enum: ["inbound", "outbound"], required: true },
    from: { type: String, default: "" },
    to: { type: String, default: "" },
    subject: { type: String, default: "" },
    text: { type: String, default: "" },
    html: { type: String, default: "" },
    providerId: { type: String, default: "" },
    status: { type: String, default: "sent" },
    clientId: { type: String, default: "", index: true },
    clientName: { type: String, default: "", trim: true, maxlength: 200 },
    category: { type: String, default: "", trim: true, maxlength: 80 },
  },
  { timestamps: true }
)

EmailMessageSchema.index({ direction: 1, createdAt: -1 })

export function toEmailQueryItem(record) {
  const source = record || {}
  const createdAt = source.createdAt ? new Date(source.createdAt) : null
  return {
    id: source._id?.toString?.() || "",
    clientId: String(source.clientId || ""),
    clientName: String(source.clientName || ""),
    email: String(source.from || ""),
    title: String(source.subject || "").replace(/^\[Smart Attorney\]\s*/i, ""),
    description: String(source.text || ""),
    recipientName: String(source.category || "Support team"),
    recipientEmail: String(source.to || ""),
    status: "Sent",
    channel: "email",
    createdAt: createdAt && Number.isFinite(createdAt.getTime()) ? createdAt.toISOString() : "",
  }
}

export default mongoose.models.EmailMessage || mongoose.model("EmailMessage", EmailMessageSchema)
