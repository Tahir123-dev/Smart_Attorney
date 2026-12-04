import mongoose from "mongoose"

const OtpCodeSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, lowercase: true, trim: true, index: true },
    codeHash: { type: String, required: true },
    flow: { type: String, default: "login" },
    name: { type: String, default: "" },
    role: { type: String, default: "client" },
    attempts: { type: Number, default: 0 },
    used: { type: Boolean, default: false },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true }
)

OtpCodeSchema.index({ email: 1, createdAt: -1 })

export default mongoose.models.OtpCode || mongoose.model("OtpCode", OtpCodeSchema)
