import mongoose from "mongoose"
import { getChatProfile } from "../../../../lib/chat-auth"
import { connectToDatabase } from "../../../../lib/db"
import { listAppointments } from "../../../../lib/appointment-service"
import Case from "../../../../models/Case"
import DiaryEntry, { toDiaryEntryItem } from "../../../../models/DiaryEntry"
import Inquiry, { toInquiryItem } from "../../../../models/Inquiry"
import Quote from "../../../../models/Quote"
import Payment from "../../../../models/Payment"
import User from "../../../../models/User"
import { toAppointmentItem } from "../../../../models/Appointment"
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
    const lawyerId = text(profile.id, 200)
    const now = new Date()
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`
    const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    const dayEnd = new Date(dayStart)
    dayEnd.setDate(dayEnd.getDate() + 1)
    const [inquiryRecords, caseCount, quoteRecords, appointmentRecords, paymentRecords, diaryRecords] = await Promise.all([
      Inquiry.find(inquiryFilter(profile)).sort({ createdAt: -1 }).limit(200).lean(),
      Case.countDocuments({ lawyerId }),
      Quote.find({ lawyerId }).sort({ createdAt: -1 }).limit(200).lean(),
      listAppointments(profile.id),
      Payment.find({ lawyerId }).sort({ paidAt: -1 }).limit(500).lean(),
      DiaryEntry.find({
        lawyerId,
        $or: [{ date: today }, { dueAt: { $gte: dayStart, $lt: dayEnd } }],
      }).sort({ date: 1, dueAt: 1, createdAt: 1 }).limit(100).lean(),
    ])

    const inquiries = inquiryRecords.map(toInquiryItem)
    const quotes = quoteRecords.map((record) => ({
      id: record._id?.toString?.() || "",
      status: text(record.status, 40),
      createdAt: record.createdAt ? new Date(record.createdAt).toISOString() : "",
    }))
    const appointments = appointmentRecords
      .filter((item) => String(item.start || "").slice(0, 10) === today)
      .sort((a, b) => String(a.start).localeCompare(String(b.start)))
      .map((item) => toAppointmentItem(item, text(item.lawyerName)))
    const diarySchedule = diaryRecords.map(toDiaryEntryItem).map((item) => ({
      id: item.id,
      date: item.date,
      title: item.title,
      details: item.details,
      matter: item.matter,
      type: item.type,
      status: item.status,
      dueAt: item.dueAt,
      clientId: item.clientId,
      clientName: item.clientName,
      clientEmail: item.clientEmail,
      visibleToClient: item.visibleToClient,
      start: item.dueAt || "",
      location: "",
    }))
    const schedule = [...appointments, ...diarySchedule].sort((a, b) => String(a.start || "").localeCompare(String(b.start || "")))

    let availability = {}
    let acceptingNewClients = true
    if (mongoose.isValidObjectId(lawyerId)) {
      const user = await User.findById(lawyerId).select("name profile").lean()
      if (user?.profile && typeof user.profile === "object") {
        availability = user.profile.availability || {}
        acceptingNewClients = user.profile.acceptingNewClients !== false
      }
    }

    return Response.json({
      stats: {
        newInquiries: inquiries.filter((item) => item.status === "New").length,
        activeCases: caseCount,
        hearingsThisWeek: appointmentRecords.filter((item) => {
          const start = new Date(item.start)
          const end = new Date(now)
          end.setDate(end.getDate() + 7)
          return Number.isFinite(start.getTime()) && start >= now && start <= end && /hearing|court/i.test(`${item.title} ${item.location} ${item.reason}`)
        }).length,
        earnedThisMonth: paymentRecords
          .filter((item) => String(item.status) === "Paid" && item.paidAt && new Date(item.paidAt) >= new Date(now.getFullYear(), now.getMonth(), 1))
          .reduce((total, item) => total + (Number(item.amount) || 0), 0),
        pendingQuotes: quotes.filter((item) => item.status === "Sent").length,
      },
      inquiries,
      schedule,
      availability,
      acceptingNewClients,
    }, { headers: { "Cache-Control": "no-store" } })
  } catch {
    return Response.json({ error: "Unable to load dashboard" }, { status: 500 })
  }
}
