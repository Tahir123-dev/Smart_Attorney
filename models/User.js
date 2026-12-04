import mongoose from "mongoose"

const UserSchema = new mongoose.Schema(
  {
    googleId: { type: String, default: "" },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: { type: String, default: "" },
    image: { type: String, default: "" },
    role: { type: String, enum: ["user", "lawyer", "firm", "admin"], default: "user" },
    passwordHash: { type: String, default: "" },
    mustSetup: { type: Boolean, default: false },
    onboardingComplete: { type: Boolean, default: false },
    approvalStatus: { type: String, enum: ["pending", "approved", "rejected"], default: "approved" },
    rejectionReason: { type: String, default: "" },
    profile: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
)

export default mongoose.models.User || mongoose.model("User", UserSchema)
