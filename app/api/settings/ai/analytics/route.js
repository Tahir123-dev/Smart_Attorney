import { isAdmin } from "../../../../../lib/auth"
import { connectToDatabase } from "../../../../../lib/db"
import { normalizeEmail } from "../../../../../lib/otp"
import AiUsage from "../../../../../models/AiUsage"

export const runtime = "nodejs"

function emptySummary() {
  return { requests: 0, messages: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0, users: 0, failures: 0 }
}

function sinceFor(range) {
  if (range === "all") return null
  const days = range === "today" ? 0 : range === "30d" ? 30 : 7
  const start = new Date()
  start.setHours(0, 0, 0, 0)
  if (days) start.setDate(start.getDate() - days)
  return start
}

export async function GET(request) {
  if (!(await isAdmin())) return Response.json({ error: "Unauthorized" }, { status: 401 })
  await connectToDatabase()
  const { searchParams } = new URL(request.url)
  const email = normalizeEmail(searchParams.get("email"))
  const since = sinceFor(searchParams.get("range"))
  const match = {}
  if (email) match.email = email
  if (since) match.createdAt = { $gte: since }

  const [summaryRow] = await AiUsage.aggregate([
    { $match: match },
    {
      $group: {
        _id: null,
        requests: { $sum: 1 },
        messages: { $sum: "$messages" },
        inputTokens: { $sum: "$inputTokens" },
        outputTokens: { $sum: "$outputTokens" },
        totalTokens: { $sum: "$totalTokens" },
        users: { $addToSet: "$userKey" },
        failures: { $sum: { $cond: ["$success", 0, 1] } },
      },
    },
    { $project: { _id: 0, users: { $size: "$users" }, requests: 1, messages: 1, inputTokens: 1, outputTokens: 1, totalTokens: 1, failures: 1 } },
  ])

  const byUser = await AiUsage.aggregate([
    { $match: match },
    {
      $group: {
        _id: "$userKey",
        userKey: { $first: "$userKey" },
        email: { $first: "$email" },
        label: { $first: "$label" },
        requests: { $sum: 1 },
        messages: { $sum: "$messages" },
        inputTokens: { $sum: "$inputTokens" },
        outputTokens: { $sum: "$outputTokens" },
        totalTokens: { $sum: "$totalTokens" },
        lastUsed: { $max: "$createdAt" },
      },
    },
    { $sort: { totalTokens: -1, requests: -1 } },
    { $limit: 500 },
  ])

  const recent = await AiUsage.find(match).sort({ createdAt: -1 }).limit(200).lean()
  return Response.json({
    range: searchParams.get("range") || "7d",
    email,
    summary: summaryRow || emptySummary(),
    byUser,
    recent,
  })
}
