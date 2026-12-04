import mongoose from "mongoose"

const CaseSchema = new mongoose.Schema(
  {
    clientId: { type: String, required: true, index: true },
    lawyerId: { type: String, default: "", index: true },
    lawyerName: { type: String, default: "", trim: true, maxlength: 200 },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    reference: {
      type: String,
      default: () => `SC-${Date.now().toString(36).toUpperCase()}`,
      trim: true,
      maxlength: 40,
    },
    openedAt: { type: Date, default: Date.now, index: true },
    status: { type: String, default: "open", trim: true, maxlength: 40 },
    progress: { type: Number, default: 0, min: 0, max: 100 },
  },
  { timestamps: true }
)

CaseSchema.index({ clientId: 1, openedAt: -1 })

function isoDate(value) {
  const date = value ? new Date(value) : null
  return date && Number.isFinite(date.getTime()) ? date.toISOString() : null
}

export function toCaseItem(record, lawyerName = "") {
  const source = record || {}
  const progress = Number(source.progress)
  return {
    id: source._id?.toString?.() || String(source.id || ""),
    title: String(source.title || ""),
    reference: String(source.reference || ""),
    lawyerName: String(lawyerName || source.lawyerName || ""),
    openedAt: isoDate(source.openedAt),
    status: String(source.status || "open"),
    progress: Number.isFinite(progress) ? Math.min(100, Math.max(0, progress)) : 0,
  }
}

export default mongoose.models.Case || mongoose.model("Case", CaseSchema)
