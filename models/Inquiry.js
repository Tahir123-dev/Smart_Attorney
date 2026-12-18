import mongoose from "mongoose"

const InquirySchema = new mongoose.Schema(
  {
    clientId: { type: String, default: "", index: true },
    clientName: { type: String, required: true, trim: true, maxlength: 200 },
    email: { type: String, default: "", trim: true, maxlength: 200 },
    company: { type: String, default: "", trim: true, maxlength: 200, index: true },
    title: { type: String, required: true, trim: true, maxlength: 240 },
    practiceArea: { type: String, default: "", trim: true, maxlength: 120 },
    budget: { type: String, default: "", trim: true, maxlength: 120 },
    urgency: { type: String, default: "Standard", trim: true, maxlength: 40 },
    description: { type: String, default: "", trim: true, maxlength: 4000 },
    analysisId: { type: String, default: "" },
    // Snapshots are read only through the owner/recipient download handler.
    reportText: { type: String, select: false },
    proposalType: { type: String, default: "query", trim: true, maxlength: 40, enum: ["proposal", "engagement letter", "query"] },
    status: { type: String, default: "New", trim: true, maxlength: 40, index: true },
    assignedTo: { type: String, default: "", trim: true, maxlength: 200, index: true },
    assignedEmail: { type: String, default: "", trim: true, maxlength: 200, index: true },
    recipientId: { type: String, default: "", trim: true, maxlength: 200, index: true },
    recipientName: { type: String, default: "", trim: true, maxlength: 200 },
    recipientEmail: { type: String, default: "", trim: true, maxlength: 200 },

  },
  { timestamps: true }
)

InquirySchema.index({ status: 1, createdAt: -1 })

function text(value, max = 4000) {
  return typeof value === "string" || typeof value === "number" ? String(value).trim().slice(0, max) : ""
}

function isoDate(value) {
  const date = value ? new Date(value) : null
  return date && Number.isFinite(date.getTime()) ? date.toISOString() : null
}

export function toInquiryItem(record) {
  const source = record || {}
  return {
    id: source._id?.toString?.() || text(source.id, 200),
    clientId: text(source.clientId, 200),
    clientName: text(source.clientName, 200),
    email: text(source.email, 200),
    company: text(source.company, 200),
    title: text(source.title, 240),
    practiceArea: text(source.practiceArea, 120),
    budget: text(source.budget, 120),
    urgency: text(source.urgency, 40) || "Standard",
    description: text(source.description),
    hasReport: Boolean(source.analysisId),
    proposalType: text(source.proposalType, 40) || "query",
    status: text(source.status, 40) || "New",
    assignedTo: text(source.assignedTo, 200),
    assignedEmail: text(source.assignedEmail, 200),
    recipientId: text(source.recipientId, 200),
    recipientName: text(source.recipientName, 200),
    recipientEmail: text(source.recipientEmail, 200),
    createdAt: isoDate(source.createdAt),
    updatedAt: isoDate(source.updatedAt),
  }
}

export default mongoose.models.Inquiry || mongoose.model("Inquiry", InquirySchema)
