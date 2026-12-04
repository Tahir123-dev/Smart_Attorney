import mongoose from "mongoose"

const PaymentSchema = new mongoose.Schema(
  {
    lawyerId: { type: String, required: true, trim: true, maxlength: 200, index: true },
    clientName: { type: String, default: "", trim: true, maxlength: 200 },
    matter: { type: String, default: "", trim: true, maxlength: 240 },
    amount: { type: Number, required: true, min: 0 },
    status: { type: String, default: "Paid", trim: true, maxlength: 40, index: true },
    paidAt: { type: Date, default: Date.now, index: true },
  },
  { timestamps: true }
)

PaymentSchema.index({ lawyerId: 1, paidAt: -1 })

function text(value, max = 200) {
  return typeof value === "string" || typeof value === "number" ? String(value).trim().slice(0, max) : ""
}

function isoDate(value) {
  const date = value ? new Date(value) : null
  return date && Number.isFinite(date.getTime()) ? date.toISOString() : null
}

export function toPaymentItem(record) {
  const source = record || {}
  const amount = Number(source.amount)
  return {
    id: source._id?.toString?.() || text(source.id, 200),
    lawyerId: text(source.lawyerId, 200),
    clientName: text(source.clientName),
    matter: text(source.matter, 240),
    amount: Number.isFinite(amount) ? amount : 0,
    status: text(source.status, 40) || "Paid",
    paidAt: isoDate(source.paidAt),
    createdAt: isoDate(source.createdAt),
  }
}

export default mongoose.models.Payment || mongoose.model("Payment", PaymentSchema)
