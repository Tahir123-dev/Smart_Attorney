import { getChatProfile } from "../../../../lib/chat-auth"
import { connectToDatabase } from "../../../../lib/db"
import { normalizeEmail } from "../../../../lib/otp.js"
import Inquiry from "../../../../models/Inquiry"
import Quote, { toQuoteItem } from "../../../../models/Quote"
import User from "../../../../models/User"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(request) {
  const profile = await getChatProfile(request)
  if (!profile || profile.role !== "client") return Response.json({ error: "Unauthorized" }, { status: 401 })

  try {
    await connectToDatabase()
    const email = normalizeEmail(profile.email)
    const or = [{ clientId: String(profile.id || "") }]
    if (email) or.push({ email })
    const inquiries = await Inquiry.find({ $or: or }).select("_id email").limit(500).lean()
    const inquiryIds = inquiries.map((item) => String(item._id || "")).filter(Boolean)
    const emails = inquiries.map((item) => normalizeEmail(item.email)).filter(Boolean)
    const quoteOr = [
      { recipientId: String(profile.id || "") },
      { inquiryId: { $in: inquiryIds } },
      { recipientEmail: { $in: emails } },
    ]
    if (email) quoteOr.push({ recipientId: email }, { recipientName: String(profile.name || "") })
    const records = await Quote.find({ $or: quoteOr }).sort({ createdAt: -1 }).limit(500).lean()
    const lawyerIds = [...new Set(records.map((item) => String(item.lawyerId || "")).filter(Boolean))]
    const lawyers = lawyerIds.length
      ? await User.find({ _id: { $in: lawyerIds } }).select("name email image").lean()
      : []
    const names = new Map(lawyers.map((item) => [String(item._id || ""), String(item.name || item.email || "Lawyer")]))
    const quotes = records.map((item) => ({ ...toQuoteItem(item), lawyerName: names.get(String(item.lawyerId || "")) || "Lawyer" }))
    return Response.json({ quotes }, { headers: { "Cache-Control": "no-store" } })
  } catch {
    return Response.json({ error: "Unable to load quotes" }, { status: 500 })
  }
}
