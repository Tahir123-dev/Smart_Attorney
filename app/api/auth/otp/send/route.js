import { connectToDatabase } from "../../../../../lib/db"
import { sendEmail } from "../../../../../lib/email"
import { generateOtpCode, hashOtpCode, isValidEmail, normalizeEmail } from "../../../../../lib/otp"
import OtpCode from "../../../../../models/OtpCode"
import User from "../../../../../models/User"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const FLOWS = ["login", "register", "reset"]
const ROLES = ["client", "lawyer", "firm"]

export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}))
    const email = normalizeEmail(body.email)
    const flow = FLOWS.includes(body.flow) ? body.flow : "login"
    const role = ROLES.includes(body.role) ? body.role : "client"
    const name = String(body.name || "").trim().slice(0, 120)

    if (!isValidEmail(email)) {
      return Response.json({ error: "A valid email is required" }, { status: 400 })
    }

    await connectToDatabase()
    if (flow === "reset") {
      const user = await User.findOne({ email }).select("_id").lean()
      if (!user) {
        return Response.json({ error: "No account found for this email" }, { status: 404 })
      }
    }

    const now = new Date()
    const recent = await OtpCode.findOne({ email, used: false, createdAt: { $gt: new Date(now.getTime() - 60000) } })
    if (recent) {
      return Response.json({ error: "Please wait before requesting another code" }, { status: 429 })
    }

    const hourlyCount = await OtpCode.countDocuments({ email, createdAt: { $gt: new Date(now.getTime() - 3600000) } })
    if (hourlyCount >= 5) {
      return Response.json({ error: "Too many code requests. Try again later." }, { status: 429 })
    }

    const code = generateOtpCode()
    await OtpCode.updateMany({ email, used: false }, { $set: { used: true } })
    const record = await OtpCode.create({
      email,
      codeHash: hashOtpCode(email, code),
      flow,
      role,
      name,
      expiresAt: new Date(now.getTime() + 600000),
    })

    try {
      await sendEmail({
        to: email,
        subject: "Your Smart Attorney verification code",
        text: `Your Smart Attorney verification code is ${code}. It expires in 10 minutes. If you did not request this, ignore this email.`,
      })
    } catch (error) {
      record.used = true
      await record.save()
      throw error
    }

    return Response.json({ ok: true, expiresIn: 600 })
  } catch {
    return Response.json({ error: "Unable to send verification code" }, { status: 500 })
  }
}
