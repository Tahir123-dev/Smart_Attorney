import mongoose from "mongoose"

const AuditLogSchema = new mongoose.Schema(
  {
    admin: { type: String, required: true, trim: true },
    adminEmail: { type: String, default: "", trim: true },
    action: { type: String, required: true, trim: true },
    target: { type: String, default: "", trim: true },
    details: { type: String, default: "", trim: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
)

AuditLogSchema.index({ createdAt: -1 })

export default mongoose.models.AuditLog || mongoose.model("AuditLog", AuditLogSchema)
