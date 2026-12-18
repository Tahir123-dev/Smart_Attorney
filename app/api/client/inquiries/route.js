import mongoose from "mongoose"
import { fetchAiBackend } from "../../../../lib/ai-backend"
import { getChatProfile } from "../../../../lib/chat-auth"
import { connectToDatabase } from "../../../../lib/db"
import { sendEmail } from "../../../../lib/email"
import { adminEmailRecipients, isMailKeyword } from "../../../../lib/admin-emails"
import { normalizeEmail } from "../../../../lib/otp.js"
import EmailMessage, { toEmailQueryItem } from "../../../../models/EmailMessage"
import Inquiry, { toInquiryItem } from "../../../../models/Inquiry"
import ChatConversation from "../../../../models/ChatConversation"
import ChatMessage from "../../../../models/ChatMessage"
import User from "../../../../models/User"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

function text(value, max = 200) {
  return typeof value === "string" || typeof value === "number" ? String(value).trim().slice(0, max) : ""
}

export async function GET(request) {
  const profile = await getChatProfile(request)
  if (!profile || profile.role !== "client") return Response.json({ error: "Unauthorized" }, { status: 401 })

  try {
    await connectToDatabase()
    const or = [{ clientId: String(profile.id || "") }]
    const email = normalizeEmail(profile.email)
    if (email) or.push({ email })
    const records = await Inquiry.find({ $or: or }).sort({ createdAt: -1 }).limit(500).lean()
    const mails = await EmailMessage.find({ clientId: String(profile.id || ""), direction: "outbound" }).sort({ createdAt: -1 }).limit(500).lean()
    const inquiries = [
      ...records.map((record) => ({ ...toInquiryItem(record), channel: "lawyer" })),
      ...mails.map(toEmailQueryItem),
    ].sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")))
    return Response.json({ inquiries }, { headers: { "Cache-Control": "no-store" } })
  } catch {
    return Response.json({ error: "Unable to load inquiries" }, { status: 500 })
  }
}

export async function POST(request) {
  const profile = await getChatProfile(request)
  if (!profile || profile.role !== "client") return Response.json({ error: "Unauthorized" }, { status: 401 })

  const body = await request.json().catch(() => null)
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return Response.json({ error: "Invalid request body" }, { status: 400 })
  }

  const analysisId = text(body.analysisId, 64)
  if (analysisId && (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(analysisId) || body.shareReport !== true)) {
    return Response.json({ error: "Confirm sharing the complete report." }, { status: 400 })
  }
  const recipientId = text(body.recipientId, 200)
  const recipientName = text(body.recipientName, 200)
  const recipientEmail = text(body.recipientEmail, 200)
  const title = text(body.title, 240) || "New query"
  const description = analysisId ? "Please review my attached AI report before our consultation." : text(body.description, 4000)
  const requestedType = text(body.proposalType, 40).toLowerCase()
  const proposalType = ["proposal", "engagement letter", "query"].includes(requestedType) ? requestedType : "query"
  if (!recipientId || !recipientName || !description) {
    return Response.json({ error: "A recipient and message are required" }, { status: 400 })
  }

  const mailKeyword = isMailKeyword(recipientId) || isMailKeyword(recipientName) || text(body.channel, 40) === "email"
  try {
    await connectToDatabase()
    if (analysisId && mailKeyword) {
      return Response.json({ error: "Reports can only be shared with approved professionals in the app." }, { status: 400 })
    }
    if (mailKeyword) {
      const recipients = await adminEmailRecipients()
      if (!recipients.length) return Response.json({ error: "No support mailbox is configured" }, { status: 500 })
      const subject = `[Smart Attorney] ${title}`
      const message = `From: ${profile.name || profile.email || "Client"}\nEmail: ${profile.email || ""}\nRecipient: ${recipientName}\n\n${description}`
      const sent = []
      for (const recipient of recipients) {
        const result = await sendEmail({ to: recipient, subject, text: message, replyTo: profile.email || "" })
        sent.push(result?.id || result?.messageId || recipient)
        await EmailMessage.create({
          direction: "outbound",
          from: profile.email || "",
          to: recipient,
          subject,
          text: message,
          providerId: String(result?.id || result?.messageId || ""),
          status: "sent",
          clientId: String(profile.id || ""),
          clientName: profile.name || "",
          category: recipientName,
        })
      }
      return Response.json({ ok: true, email: true, recipients }, { headers: { "Cache-Control": "no-store" } })
    }

    if (!mongoose.isValidObjectId(recipientId)) {
      return Response.json({ error: "Send this query to a lawyer you have already messaged" }, { status: 403 })
    }
    const lawyer = await User.findById(recipientId).select("name email role approvalStatus").lean()
    if (!lawyer || !["lawyer", "firm"].includes(String(lawyer.role || "")) || lawyer.approvalStatus !== "approved") {
      return Response.json({ error: "Send this query to a lawyer you have already messaged" }, { status: 403 })
    }
    let reportText
    if (analysisId) {
      // Resolve the caller's own report on the server. Never accept a client-supplied snapshot.
      const response = await fetchAiBackend("/api/v1/analysis/" + analysisId, { user: profile })
      if (!response.ok) return Response.json({ error: "Report unavailable." }, { status: response.status })
      const report = await response.json()
      if (report.status !== "COMPLETED" || !report.legal_report_md) {
        return Response.json({ error: "Wait until the report has finished." }, { status: 409 })
      }
      const review = report.verified && report.agent_trace?.review_required === false
        ? "Recognized citations matched retrieved sources. Lawyer review is still required."
        : "Lawyer review required. Citation checks are incomplete."
      reportText = [review, report.case_summary, report.legal_report_md].filter(Boolean).join("\n\n")
    } else {
      const conversation = await ChatConversation.findOne({ kind: "p2p", participants: { $all: [String(profile.id), recipientId] } }).lean()
      if (!conversation || !(await ChatMessage.exists({ conversationId: conversation._id }))) {
        return Response.json({ error: "Send this query to a lawyer you have already messaged" }, { status: 403 })
      }
    }

    const created = await Inquiry.create({
      clientId: String(profile.id || ""),
      clientName: profile.name || "",
      email: profile.email || "",
      title,
      description,
      proposalType,
      status: "New",
      recipientId,
      recipientName: lawyer.name || recipientName,
      analysisId,
      reportText,
      recipientEmail: lawyer.email || recipientEmail,
      assignedTo: recipientId,
      assignedEmail: lawyer.email || "",
    })
    return Response.json({ ok: true, inquiry: { ...toInquiryItem(created), channel: "lawyer" } }, { headers: { "Cache-Control": "no-store" } })
  } catch {
    return Response.json({ error: "Unable to send query" }, { status: 500 })
  }
}
