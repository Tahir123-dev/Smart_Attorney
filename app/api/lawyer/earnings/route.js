import { getChatProfile } from "../../../../lib/chat-auth"
import { connectToDatabase } from "../../../../lib/db"
import Payment, { toPaymentItem } from "../../../../models/Payment"
import Quote from "../../../../models/Quote"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

function text(value, max = 200) {
  return typeof value === "string" || typeof value === "number" ? String(value).trim().slice(0, max) : ""
}

function sum(records, status) {
  return records
    .filter((item) => !status || item.status === status)
    .reduce((total, item) => total + item.amount, 0)
}

export async function GET(request) {
  const profile = await getChatProfile(request)
  if (!profile) return Response.json({ error: "Unauthorized" }, { status: 401 })
  if (profile.role !== "lawyer") return Response.json({ error: "Forbidden" }, { status: 403 })

  try {
    await connectToDatabase()
    const [records, quotes] = await Promise.all([
      Payment.find({ lawyerId: text(profile.id, 200) }).sort({ paidAt: -1 }).limit(500).lean(),
      Quote.find({ lawyerId: text(profile.id, 200) }).sort({ createdAt: -1 }).limit(500).lean(),
    ])
    const payments = records.map(toPaymentItem)
    const now = new Date()
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1)
    const thisMonth = payments
      .filter((item) => item.status === "Paid" && item.paidAt && new Date(item.paidAt) >= monthStart)
      .reduce((total, item) => total + item.amount, 0)
    const outstanding = sum(payments, "Pending")
    const paidOut = sum(payments, "Paid")
    const matters = new Set(payments.filter((item) => item.status === "Paid" && item.matter).map((item) => item.matter))
    const accepted = quotes.filter((quote) => String(quote.status || "").toLowerCase() === "accepted")
    const months = Array.from({ length: 6 }, (_, index) => {
      const date = new Date(now.getFullYear(), now.getMonth() - 5 + index, 1)
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`
      const total = payments
        .filter((item) => item.status === "Paid" && item.paidAt && item.paidAt.slice(0, 7) === key)
        .reduce((value, item) => value + item.amount, 0)
      return { label: date.toLocaleString("en-US", { month: "short" }), total, key }
    })
    const peak = Math.max(1, ...months.map((item) => item.total))
    const chart = months.map((item) => ({ label: item.label, total: item.total, height: Math.max(4, Math.round((item.total / peak) * 100)) }))
    return Response.json({
      payments,
      quoteCount: quotes.length,
      acceptedQuoteCount: accepted.length,
      stats: {
        thisMonth,
        outstanding,
        paidOut,
        avgPerCase: matters.size ? Math.round(paidOut / matters.size) : 0,
      },
      chart,
    }, { headers: { "Cache-Control": "no-store" } })
  } catch {
    return Response.json({ error: "Unable to load earnings" }, { status: 500 })
  }
}
