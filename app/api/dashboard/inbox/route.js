import mongoose from "mongoose"
import { getChatProfile } from "../../../../lib/chat-auth"
import { connectToDatabase } from "../../../../lib/db"
import { normalizeEmail } from "../../../../lib/otp.js"
import ChatFile from "../../../../models/ChatFile"
import EmailMessage, { toEmailQueryItem } from "../../../../models/EmailMessage"
import Inquiry, { toInquiryItem } from "../../../../models/Inquiry"
import Quote, { toQuoteItem } from "../../../../models/Quote"
import User from "../../../../models/User"
import { inquiryFilter } from "../../lawyer/inquiries/route"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

function text(value, max = 200) {
  return typeof value === "string" || typeof value === "number" ? String(value).trim().slice(0, max) : ""
}

function iso(value) {
  const date = value ? new Date(value) : null
  return date && Number.isFinite(date.getTime()) ? date.toISOString() : ""
}

function attachmentKind(fileName, fileType) {
  const name = text(fileName, 300).toLowerCase()
  const mime = text(fileType, 120).toLowerCase()
  const extension = (name.match(/\.([a-z0-9]{2,6})$/) || [])[1] || ""
  if (mime.startsWith("image/") || ["jpg", "jpeg", "png", "gif", "webp", "svg", "bmp", "heic"].includes(extension)) return "img"
  if (extension === "pdf" || mime === "application/pdf") return "pdf"
  if (mime.includes("spreadsheet") || ["xlsx", "xls", "csv", "ods"].includes(extension)) return "xlsx"
  if (mime.includes("word") || ["doc", "docx", "rtf", "odt", "txt"].includes(extension)) return "doc"
  if (mime.includes("presentation") || ["ppt", "pptx", "odp"].includes(extension)) return "ppt"
  if (mime.startsWith("video/") || ["mp4", "mov", "avi", "mkv", "webm"].includes(extension)) return "video"
  if (mime.startsWith("audio/") || ["mp3", "wav", "m4a", "ogg"].includes(extension)) return "audio"
  if (["zip", "rar", "7z", "tar", "gz"].includes(extension)) return "zip"
  return "file"
}

function attachmentSummary(files) {
  const counts = new Map()
  for (const file of files) {
    const kind = attachmentKind(file.fileName, file.fileType)
    counts.set(kind, (counts.get(kind) || 0) + 1)
  }
  const attachments = [...counts.entries()]
    .map(([kind, count]) => ({ kind, count }))
    .sort((a, b) => b.count - a.count || a.kind.localeCompare(b.kind))
  return { attachments, attachmentTotal: files.length }
}

function mailItem(value) {
  return {
    id: text(value.id, 200),
    kind: text(value.kind, 40),
    direction: value.direction === "out" ? "out" : "in",
    senderId: text(value.senderId, 200),
    senderName: text(value.senderName, 200) || "Smart Attorney",
    senderEmail: text(value.senderEmail, 200),
    senderImage: text(value.senderImage, 500),
    subject: text(value.subject, 240) || "Message",
    preview: text(value.preview, 260),
    status: text(value.status, 40),
    proposalType: text(value.proposalType, 40),
    company: text(value.company, 200),
    createdAt: iso(value.createdAt),
    attachments: Array.isArray(value.attachments) ? value.attachments : [],
    attachmentTotal: Number(value.attachmentTotal) || 0,
    documentIds: Array.isArray(value.documentIds) ? value.documentIds.map((id) => text(id, 200)) : [],
    meta: value.meta && typeof value.meta === "object" ? value.meta : {},
  }
}

export async function GET(request) {
  const profile = await getChatProfile(request)
  if (!profile) return Response.json({ error: "Unauthorized" }, { status: 401 })

  const role = profile.role === "lawyer" ? "lawyer" : "client"
  const id = String(profile.id || "")
  const email = normalizeEmail(profile.email)
  const params = request.nextUrl.searchParams
  const statusFilter = text(params.get("status"), 40).toLowerCase()
  const kindFilter = text(params.get("kind"), 40).toLowerCase()
  const directionFilter = text(params.get("direction"), 10).toLowerCase()
  const typeFilter = text(params.get("type"), 40).toLowerCase()
  const companyFilter = text(params.get("company"), 200).toLowerCase()

  try {
    await connectToDatabase()
    const items = []

    if (role === "lawyer") {
      const records = await Inquiry.find(inquiryFilter(profile)).sort({ createdAt: -1 }).limit(500).lean()
      for (const record of records) {
        const inquiry = toInquiryItem(record)
        items.push(mailItem({
          id: `inquiry-${inquiry.id}`,
          kind: "inquiry",
          direction: "in",
          senderId: inquiry.clientId || inquiry.email,
          senderName: inquiry.clientName || inquiry.email || "Prospective client",
          senderEmail: inquiry.email,
          subject: inquiry.title || "New inquiry",
          preview: [inquiry.description, inquiry.company, inquiry.budget].filter(Boolean).join(" · "),
          status: inquiry.status,
          proposalType: inquiry.proposalType,
          company: inquiry.company,
          createdAt: inquiry.createdAt,
          meta: {
            recordId: inquiry.id, hasReport: inquiry.hasReport,
            company: inquiry.company,
            practiceArea: inquiry.practiceArea,
            budget: inquiry.budget,
            urgency: inquiry.urgency,
            description: inquiry.description,
            recipientName: inquiry.recipientName,
          },
        }))
      }

      const quotes = await Quote.find({ lawyerId: id }).sort({ createdAt: -1 }).limit(500).lean()
      for (const record of quotes) {
        const quote = toQuoteItem(record)
        const amount = `$${Math.round(quote.amount || 0).toLocaleString("en-US")}`
        items.push(mailItem({
          id: `quote-${quote.id}`,
          kind: "quote",
          direction: "out",
          senderId: id,
          senderName: profile.name || "You",
          senderEmail: profile.email || "",
          subject: `${quote.proposalType === "engagement letter" ? "Engagement letter" : quote.proposalType === "query" ? "Query" : "Proposal"} sent · ${quote.title || quote.recipientName || "Legal services"}`,
          preview: [amount, quote.feeType, quote.message].filter(Boolean).join(" · "),
          status: quote.status,
          proposalType: quote.proposalType,
          company: quote.recipientCompany,
          createdAt: quote.createdAt,
          meta: {
            recordId: quote.id,
            recipientName: quote.recipientName,
            recipientCompany: quote.recipientCompany,
            title: quote.title,
            reference: quote.reference,
            amount: quote.amount,
            feeType: quote.feeType,
            message: quote.message,
            options: quote.options,
            status: quote.status,
            signedAt: quote.signedAt,
          },
        }))
      }
    } else {
      const or = [{ clientId: id }]
      if (email) or.push({ email })
      const records = await Inquiry.find({ $or: or }).sort({ createdAt: -1 }).limit(500).lean()
      for (const record of records) {
        const inquiry = toInquiryItem(record)
        items.push(mailItem({
          id: `inquiry-${inquiry.id}`,
          kind: "inquiry",
          direction: "out",
          senderId: id,
          senderName: "You",
          senderEmail: profile.email || "",
          subject: inquiry.title || "New query",
          preview: [inquiry.description, inquiry.recipientName].filter(Boolean).join(" · "),
          status: inquiry.status,
          proposalType: inquiry.proposalType,
          company: inquiry.recipientName,
          createdAt: inquiry.createdAt,
          meta: { recordId: inquiry.id, hasReport: inquiry.hasReport, recipientName: inquiry.recipientName, description: inquiry.description, proposalType: inquiry.proposalType },
        }))
      }

      const mails = await EmailMessage.find({ clientId: id, direction: "outbound" }).sort({ createdAt: -1 }).limit(500).lean()
      for (const record of mails) {
        const mail = toEmailQueryItem(record)
        items.push(mailItem({
          id: `email-${mail.id}`,
          kind: "email",
          direction: "out",
          senderId: id,
          senderName: "You",
          senderEmail: mail.email || profile.email || "",
          subject: mail.title || "Email query",
          preview: mail.description,
          status: mail.status,
          createdAt: mail.createdAt,
          meta: {
            recordId: mail.id,
            recipientName: mail.recipientName,
            recipientEmail: mail.recipientEmail,
            description: mail.description,
          },
        }))
      }

      const inquiryIds = records.map((record) => String(record._id || "")).filter(Boolean)
      const inquiryEmails = records.map((record) => normalizeEmail(record.email)).filter(Boolean)
      const quoteOr = [
        { recipientId: id },
        { inquiryId: { $in: inquiryIds } },
        { recipientEmail: { $in: inquiryEmails } },
      ]
      if (email) quoteOr.push({ recipientId: email }, { recipientName: String(profile.name || "") })
      const quotes = await Quote.find({ $or: quoteOr }).sort({ createdAt: -1 }).limit(500).lean()
      const lawyerIds = [...new Set(quotes.map((record) => String(record.lawyerId || "")).filter((value) => mongoose.isValidObjectId(value)))]
      const lawyers = lawyerIds.length
        ? await User.find({ _id: { $in: lawyerIds } }).select("name email image").lean()
        : []
      const lawyerById = new Map(lawyers.map((lawyer) => [String(lawyer._id || ""), lawyer]))
      for (const record of quotes) {
        const quote = toQuoteItem(record)
        const lawyer = lawyerById.get(quote.lawyerId)
        const amount = `$${Math.round(quote.amount || 0).toLocaleString("en-US")}`
        items.push(mailItem({
          id: `quote-${quote.id}`,
          kind: "quote",
          direction: "in",
          senderId: quote.lawyerId,
          senderName: String(lawyer?.name || lawyer?.email || "Lawyer"),
          senderEmail: String(lawyer?.email || ""),
          senderImage: String(lawyer?.image || ""),
          subject: `${quote.proposalType === "engagement letter" ? "Engagement letter" : quote.proposalType === "query" ? "Query" : "Proposal"} received · ${quote.title || "Legal services"}`,
          preview: [amount, quote.feeType, quote.message].filter(Boolean).join(" · "),
          status: quote.status,
          proposalType: quote.proposalType,
          createdAt: quote.createdAt,
          meta: {
            recordId: quote.id,
            amount: quote.amount,
            feeType: quote.feeType,
            message: quote.message,
            options: quote.options,
          },
        }))
      }
    }

    const fileFilter = role === "lawyer"
      ? { scope: "case", purpose: "document", sharedWith: id }
      : {
          scope: "case",
          purpose: "document",
          $or: [{ sharedWith: id }, { uploadedBy: id, sharedWith: { $exists: true, $ne: [] } }],
        }
    const files = await ChatFile.find(fileFilter).sort({ createdAt: -1 }).limit(1000).lean()
    const uploaderIds = [...new Set(files.map((file) => String(file.uploadedBy || "")).filter((value) => mongoose.isValidObjectId(value)))]
    const uploaders = uploaderIds.length
      ? await User.find({ _id: { $in: uploaderIds } }).select("name email image").lean()
      : []
    const userById = new Map(uploaders.map((user) => [String(user._id || ""), user]))
    const groups = new Map()
    for (const file of files) {
      const events = Array.isArray(file.shareEvents) && file.shareEvents.length
        ? file.shareEvents.filter((event) => {
            const recipients = (event.sharedWith || []).map(String)
            return recipients.includes(id) || (String(file.uploadedBy || "") === id && recipients.length > 0)
          })
        : [{
            batchId: text(file.shareBatchId, 200) || `legacy-${text(file.uploadedBy, 200)}-${iso(file.sharedAt || file.createdAt).slice(0, 10)}`,
            sharedAt: file.sharedAt || file.createdAt,
            sharedBy: text(file.sharedBy, 200) || String(file.uploadedBy || ""),
          }]
      for (const event of events) {
        const key = text(event.batchId, 200)
          || `legacy-${text(file.uploadedBy, 200)}-${iso(event.sharedAt || file.createdAt).slice(0, 10)}`
        if (!groups.has(key)) groups.set(key, [])
        groups.get(key).push({ file, sharedAt: event.sharedAt || file.createdAt, sharedBy: text(event.sharedBy, 200) })
      }
    }
    for (const [batchId, entries] of groups) {
      entries.sort((a, b) => String(b.sharedAt || "").localeCompare(String(a.sharedAt || "")))
      const first = entries[0]
      const file = first.file
      const outgoing = String(file.uploadedBy || "") === id
      const uploader = userById.get(String(file.uploadedBy || ""))
      const senderName = outgoing ? "You" : String(uploader?.name || uploader?.email || profile.name || "Client")
      const { attachments, attachmentTotal } = attachmentSummary(entries.map((entry) => entry.file))
      items.push(mailItem({
        id: `documents-${batchId}`,
        kind: "documents",
        direction: outgoing ? "out" : "in",
        senderId: String(file.uploadedBy || ""),
        senderName,
        senderEmail: String(uploader?.email || ""),
        senderImage: String(uploader?.image || ""),
        subject: outgoing
          ? `Documents shared · ${entries.length} file${entries.length === 1 ? "" : "s"}`
          : `Documents from ${senderName}`,
        preview: entries.slice(0, 4).map((entry) => text(entry.file.fileName, 300)).filter(Boolean).join(", "),
        status: outgoing ? "Sent" : "New",
        createdAt: first.sharedAt || file.createdAt,
        attachments,
        attachmentTotal,
        documentIds: entries.map((entry) => String(entry.file._id || "")).filter(Boolean),
        meta: {
          batchId,
          sharedAt: iso(first.sharedAt),
          sharedBy: first.sharedBy,
          fileNames: entries.map((entry) => text(entry.file.fileName, 300)).filter(Boolean),
        },
      }))
    }

    const filtered = items.filter((item) => {
      if (kindFilter && item.kind !== kindFilter) return false
      if (directionFilter && item.direction !== directionFilter) return false
      const statusValues = ["new", "accepted", "quoted", "sent", "viewed", "signed"]
      const statusMatch = statusFilter || statusValues.includes(typeFilter) ? statusFilter || typeFilter : ""
      if (statusMatch && String(item.status || "").toLowerCase() !== statusMatch) return false
      if (companyFilter && String(item.company || "").toLowerCase() !== companyFilter) return false
      if (typeFilter && !statusValues.includes(typeFilter)) {
        const type = String(item.proposalType || "").toLowerCase()
        const kind = String(item.kind || "").toLowerCase()
        if (typeFilter === "query") {
          if (kind !== "inquiry" && type !== "query" && kind !== "email") return false
        } else if (typeFilter === "documents" || typeFilter === "email" || typeFilter === "quote" || typeFilter === "inquiry") {
          if (kind !== typeFilter) return false
        } else if (type !== typeFilter) {
          return false
        }
      }
      return true
    })
    filtered.sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")))
    return Response.json({ items: filtered, total: filtered.length, profile: { id, name: profile.name || "", role } }, { headers: { "Cache-Control": "no-store" } })
  } catch {
    return Response.json({ error: "Unable to load inbox" }, { status: 500 })
  }
}
