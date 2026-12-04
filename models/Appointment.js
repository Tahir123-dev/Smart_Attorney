import mongoose from "mongoose"

const AppointmentSchema = new mongoose.Schema(
  {
    clientId: { type: String, required: true, index: true },
    lawyerId: { type: String, required: true, index: true },
    title: { type: String, default: "", trim: true, maxlength: 200 },
    start: { type: Date, required: true, index: true },
    end: { type: Date, required: true, index: true },
    location: { type: String, default: "", trim: true, maxlength: 300 },
    reason: { type: String, default: "", trim: true, maxlength: 1000 },
    status: {
      type: String,
      enum: ["scheduled", "completed", "cancelled"],
      default: "scheduled",
      index: true,
    },
  },
  { timestamps: true }
)

AppointmentSchema.index({ lawyerId: 1, start: 1, end: 1 })

function isoDate(value) {
  const date = value ? new Date(value) : null
  return date && Number.isFinite(date.getTime()) ? date.toISOString() : null
}

export function toAppointmentItem(record, lawyerName = "") {
  const source = record || {}
  const name = String(lawyerName || source.lawyerName || "")
  return {
    id: source._id?.toString?.() || String(source.id || ""),
    title: String(source.title || source.reason || (name ? `Meeting with ${name}` : "")),
    start: isoDate(source.start) || "",
    end: isoDate(source.end) || "",
    location: String(source.location || ""),
    status: String(source.status || "scheduled"),
    lawyerName: name,
    lawyerId: String(source.lawyerId || ""),
  }
}

export default mongoose.models.Appointment || mongoose.model("Appointment", AppointmentSchema)
