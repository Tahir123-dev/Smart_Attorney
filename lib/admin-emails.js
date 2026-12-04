import { ADMIN_EMAIL } from "./admin.js"
import { connectToDatabase } from "./db.js"
import { isValidEmail, normalizeEmail } from "./otp.js"
import User from "../models/User.js"

export async function adminEmailRecipients() {
  await connectToDatabase()
  const records = await User.find({ role: "admin" }).select("email").lean()
  const candidates = [
    ADMIN_EMAIL,
    process.env.ADMIN_EMAIL,
    process.env.SUPPORT_EMAIL,
    process.env.COMPANY_EMAIL,
    process.env.EMAIL_TO,
    process.env.EMAIL_FROM,
    ...records.map((record) => record?.email),
  ]
  const seen = new Set()
  return candidates
    .map(normalizeEmail)
    .filter((email) => isValidEmail(email) && !seen.has(email) && seen.add(email))
}

export function isMailKeyword(value) {
  return /^(support|admin|administration|company|office|contact us)$/i.test(String(value || "").trim())
}
