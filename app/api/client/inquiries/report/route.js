import mongoose from "mongoose"
import { getChatProfile } from "../../../../../lib/chat-auth"
import { connectToDatabase } from "../../../../../lib/db"
import Inquiry from "../../../../../models/Inquiry"
import User from "../../../../../models/User"

export const runtime = "nodejs"

export async function GET(request) {
  const profile = await getChatProfile(request)
  if (!profile) return Response.json({ error: "Unauthorized" }, { status: 401 })
  const id = request.nextUrl.searchParams.get("inquiryId")
  const unavailable = () => Response.json({ error: "Report unavailable" }, { status: 404 })
  if (!mongoose.isValidObjectId(id)) return unavailable()

  await connectToDatabase()
  const scope = profile.role === "client"
    ? { clientId: profile.id }
    : { recipientId: profile.id, assignedTo: profile.id }
  if (profile.role !== "client" && !await User.exists({
    _id: profile.id,
    role: { $in: ["lawyer", "firm"] },
    approvalStatus: "approved",
  })) return unavailable()
  const inquiry = await Inquiry.findOne({ _id: id, ...scope }).select("+reportText").lean()
  if (!inquiry?.reportText) return unavailable()
  return new Response(inquiry.reportText, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Disposition": 'attachment; filename="legal-report.txt"',
      "Cache-Control": "private, no-store",
    },
  })
}
