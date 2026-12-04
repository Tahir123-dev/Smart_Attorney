import mongoose from "mongoose"

const SettingSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, lowercase: true, trim: true },
    value: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { timestamps: true }
)

export default mongoose.models.Setting || mongoose.model("Setting", SettingSchema)
