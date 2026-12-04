import { getChatProfile } from "../../../../lib/chat-auth"
import { connectToDatabase } from "../../../../lib/db"
import Inquiry, { toInquiryItem } from "../../../../models/Inquiry"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

function text(value, max = 200) {
  return typeof value === "string" || typeof value === "number" ? String(value).trim().slice(0, max) : ""
}

export function inquiryFilter(profile) {
  const email = text(profile?.email).toLowerCase()
  return {
    $or: [
      { assignedTo: text(profile?.id, 200) },
      { assignedTo: email },
      { assignedEmail: email },
      { assignedTo: "" },
    ],
  }
}

export async function GET(request) {
  const profile = await getChatProfile(request)
  if (!profile) return Response.json({ error: "Unauthorized" }, { status: 401 })
  if (profile.role !== "lawyer") return Response.json({ error: "Forbidden" }, { status: 403 })

  const company = text(request.nextUrl.searchParams.get("company"), 200)
  const filter = inquiryFilter(profile)
  if (company) filter.company = company

  try {
    await connectToDatabase()
    const records = await Inquiry.find(filter).sort({ createdAt: -1 }).limit(500).lean()
    const inquiries = records.map(toInquiryItem)
    const companies = [...new Set(inquiries.map((item) => item.company).filter(Boolean))].sort()
    return Response.json({ inquiries, companies }, { headers: { "Cache-Control": "no-store" } })
  } catch {
    return Response.json({ error: "Unable to load inquiries" }, { status: 500 })
  }
}
