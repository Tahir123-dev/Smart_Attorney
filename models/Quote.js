import mongoose from "mongoose"

const QuoteSchema = new mongoose.Schema(
  {
    inquiryId: { type: String, default: "", trim: true, maxlength: 200, index: true },
    lawyerId: { type: String, required: true, trim: true, maxlength: 200, index: true },
    recipientId: { type: String, default: "", trim: true, maxlength: 200, index: true },
    recipientName: { type: String, default: "", trim: true, maxlength: 200 },
    recipientCompany: { type: String, default: "", trim: true, maxlength: 200 },
    recipientEmail: { type: String, default: "", trim: true, maxlength: 200, index: true },
    clientName: { type: String, default: "", trim: true, maxlength: 200 },
    title: { type: String, default: "", trim: true, maxlength: 240 },
    reference: { type: String, default: "", trim: true, maxlength: 120 },
    feeType: { type: String, default: "fixed fee", trim: true, maxlength: 60 },
    amount: { type: Number, default: 0, min: 0 },
    options: { type: [String], default: [] },
    message: { type: String, default: "", trim: true, maxlength: 20000 },
    proposalType: { type: String, enum: ["proposal", "engagement letter", "query"], default: "proposal", index: true },
    status: { type: String, default: "Sent", trim: true, maxlength: 40, index: true },
    validDays: { type: Number, default: 7, min: 1, max: 90 },
    signatureRequired: { type: Boolean, default: true },
    reminderDays: { type: Number, default: 7, min: 1, max: 90 },
    signedAt: { type: Date, default: null },
  },
  { timestamps: true }
)

QuoteSchema.index({ lawyerId: 1, createdAt: -1 })

function text(value, max = 200) {
  return typeof value === "string" || typeof value === "number" ? String(value).trim().slice(0, max) : ""
}

function isoDate(value) {
  const date = value ? new Date(value) : null
  return date && Number.isFinite(date.getTime()) ? date.toISOString() : null
}

export function toQuoteItem(record) {
  const source = record || {}
  const amount = Number(source.amount)
  return {
    id: source._id?.toString?.() || text(source.id, 200),
    inquiryId: text(source.inquiryId, 200),
    lawyerId: text(source.lawyerId, 200),
    recipientId: text(source.recipientId, 200),
    recipientName: text(source.recipientName),
    recipientCompany: text(source.recipientCompany),
    recipientEmail: text(source.recipientEmail),
    clientName: text(source.clientName),
    title: text(source.title, 240),
    reference: text(source.reference, 120),
    feeType: text(source.feeType, 60) || "fixed fee",
    amount: Number.isFinite(amount) ? amount : 0,
    options: Array.isArray(source.options) ? source.options.map((item) => text(item, 160)).filter(Boolean) : [],
    message: text(source.message, 20000),
    proposalType: ["proposal", "engagement letter", "query"].includes(text(source.proposalType, 40))
      ? text(source.proposalType, 40)
      : "proposal",
    status: text(source.status, 40) || "Sent",
    validDays: Number(source.validDays) || 7,
    signatureRequired: source.signatureRequired !== false,
    reminderDays: Number(source.reminderDays) || 7,
    signedAt: isoDate(source.signedAt),
    createdAt: isoDate(source.createdAt),
    updatedAt: isoDate(source.updatedAt),
  }
}

export default mongoose.models.Quote || mongoose.model("Quote", QuoteSchema)
