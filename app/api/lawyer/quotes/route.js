import { getChatProfile } from "../../../../lib/chat-auth"
import { connectToDatabase } from "../../../../lib/db"
import { normalizeEmail } from "../../../../lib/otp.js"
import Inquiry, { toInquiryItem } from "../../../../models/Inquiry"
import Quote, { toQuoteItem } from "../../../../models/Quote"
import { inquiryFilter } from "../inquiries/route"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

function text(value, max = 200) {
  return typeof value === "string" || typeof value === "number" ? String(value).trim().slice(0, max) : ""
}

export async function GET(request) {
  const profile = await getChatProfile(request)
  if (!profile) return Response.json({ error: "Unauthorized" }, { status: 401 })
  if (profile.role !== "lawyer") return Response.json({ error: "Forbidden" }, { status: 403 })

  try {
    await connectToDatabase()
    const records = await Quote.find({ lawyerId: text(profile.id, 200) }).sort({ createdAt: -1 }).limit(500).lean()
    return Response.json({ quotes: records.map(toQuoteItem) }, { headers: { "Cache-Control": "no-store" } })
  } catch {
    return Response.json({ error: "Unable to load quotes" }, { status: 500 })
  }
}

export async function POST(request) {
  const profile = await getChatProfile(request)
  if (!profile) return Response.json({ error: "Unauthorized" }, { status: 401 })
  if (profile.role !== "lawyer") return Response.json({ error: "Forbidden" }, { status: 403 })

  const body = await request.json().catch(() => null)
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return Response.json({ error: "Invalid request body" }, { status: 400 })
  }

  const amount = Number(body.amount)
  const feeType = text(body.feeType, 60) || "fixed fee"
  const recipientName = text(body.recipientName)
  const inquiryId = text(body.inquiryId, 200)
  if (!Number.isFinite(amount) || amount <= 0 || !recipientName) {
    return Response.json({ error: "A recipient and valid amount are required" }, { status: 400 })
  }

  const options = Array.isArray(body.options)
    ? body.options.map((item) => text(item, 160)).filter(Boolean).slice(0, 10)
    : []

  try {
    await connectToDatabase()
    let inquiry = null
    if (inquiryId) {
      const owned = await Inquiry.findOne({ _id: inquiryId, ...inquiryFilter(profile) }).lean()
      if (!owned) return Response.json({ error: "Inquiry not available" }, { status: 403 })
      inquiry = toInquiryItem(owned)
    }

    const created = await Quote.create({
      inquiryId,
      lawyerId: text(profile.id, 200),
      recipientId: text(body.recipientId, 200),
      recipientName,
      recipientCompany: text(body.recipientCompany),
      recipientEmail: normalizeEmail(text(body.recipientEmail, 200)) || text(body.recipientEmail, 200),
      clientName: inquiry?.clientName || recipientName,
      title: inquiry?.title || text(body.title, 240),
      reference: text(body.reference, 120),
      feeType,
      amount: Math.round(amount),
      options,
      message: text(body.message, 20000),
      proposalType: ["proposal", "engagement letter", "query"].includes(text(body.proposalType, 40))
        ? text(body.proposalType, 40)
        : "proposal",
      status: "Sent",
      validDays: Math.min(90, Math.max(1, Number(body.validDays) || 7)),
      signatureRequired: body.signatureRequired !== false,
      reminderDays: Math.min(90, Math.max(1, Number(body.reminderDays) || 7)),
    })

    if (inquiryId) await Inquiry.updateOne({ _id: inquiryId }, { $set: { status: "Quoted" } })
    return Response.json({ quote: toQuoteItem(created) }, { headers: { "Cache-Control": "no-store" } })
  } catch {
    return Response.json({ error: "Unable to send quote" }, { status: 500 })
  }
}

export async function PATCH(request) {
  const profile = await getChatProfile(request)
  if (!profile) return Response.json({ error: "Unauthorized" }, { status: 401 })

  const body = await request.json().catch(() => null)
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return Response.json({ error: "Invalid request body" }, { status: 400 })
  }

  const id = text(body.id || body.quoteId, 200)
  const status = text(body.status, 40)
  const allowed = ["Sent", "Viewed", "Signed", "Accepted"]
  if (!id || !allowed.includes(status)) {
    return Response.json({ error: "A valid quote and status are required" }, { status: 400 })
  }

  const email = normalizeEmail(profile.email)
  const recipientQuery = []
  if (text(profile.id, 200)) recipientQuery.push({ recipientId: text(profile.id, 200) })
  if (email) recipientQuery.push({ recipientEmail: email })
  if (text(profile.email, 200)) recipientQuery.push({ recipientEmail: text(profile.email, 200) })
  const query = profile.role === "lawyer"
    ? { _id: id, lawyerId: text(profile.id, 200) }
    : { _id: id, $or: recipientQuery.length ? recipientQuery : [{ recipientId: "" }] }

  try {
    await connectToDatabase()
    const owned = await Quote.findOne(query).lean()
    if (!owned) return Response.json({ error: "Quote not available" }, { status: 403 })
    const update = { status, signedAt: status === "Signed" ? new Date() : owned.signedAt || null }
    const updated = await Quote.findByIdAndUpdate(id, { $set: update }, { new: true }).lean()
    return Response.json({ quote: toQuoteItem(updated) }, { headers: { "Cache-Control": "no-store" } })
  } catch {
    return Response.json({ error: "Unable to update quote" }, { status: 500 })
  }
}
