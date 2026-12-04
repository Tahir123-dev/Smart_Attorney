import mongoose from "mongoose"

const AiUserSettingSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    enabled: { type: Boolean, default: true },
  },
  { timestamps: true }
)

export default mongoose.models.AiUserSetting || mongoose.model("AiUserSetting", AiUserSettingSchema)
