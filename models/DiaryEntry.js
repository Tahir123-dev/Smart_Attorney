import mongoose from "mongoose"

const DiaryEntrySchema = new mongoose.Schema(
  {
    lawyerId: { type: String, required: true, trim: true, maxlength: 200, index: true },
    date: { type: String, required: true, trim: true, match: /^\d{4}-\d{2}-\d{2}$/, index: true },
    title: { type: String, required: true, trim: true, maxlength: 240 },
    details: { type: String, default: "", trim: true, maxlength: 4000 },
    matter: { type: String, default: "", trim: true, maxlength: 200 },
    clientId: { type: String, default: "", trim: true, maxlength: 200, index: true },
    clientName: { type: String, default: "", trim: true, maxlength: 200 },
    clientEmail: { type: String, default: "", trim: true, maxlength: 200, index: true },
    type: { type: String, default: "note", trim: true, maxlength: 40, index: true },
    status: { type: String, default: "Logged", trim: true, maxlength: 40 },
    dueAt: { type: Date, default: null },
    visibleToClient: { type: Boolean, default: false, index: true },
  },
  { timestamps: true }
)

DiaryEntrySchema.index({ lawyerId: 1, date: 1 })

function text(value, max = 200) {
  return typeof value === "string" || typeof value === "number" ? String(value).trim().slice(0, max) : ""
}

function isoDate(value) {
  const date = value ? new Date(value) : null
  return date && Number.isFinite(date.getTime()) ? date.toISOString() : null
}

export function toDiaryEntryItem(record) {
  const source = record || {}
  return {
    id: source._id?.toString?.() || text(source.id, 200),
    lawyerId: text(source.lawyerId, 200),
    date: text(source.date, 10),
    title: text(source.title, 240),
    details: text(source.details, 4000),
    matter: text(source.matter),
    clientId: text(source.clientId),
    clientName: text(source.clientName),
    clientEmail: text(source.clientEmail),
    type: text(source.type, 40) || "note",
    status: text(source.status, 40) || "Logged",
    dueAt: isoDate(source.dueAt),
    visibleToClient: source.visibleToClient === true,
    createdAt: isoDate(source.createdAt),
    updatedAt: isoDate(source.updatedAt),
  }
}

export default mongoose.models.DiaryEntry || mongoose.model("DiaryEntry", DiaryEntrySchema)
