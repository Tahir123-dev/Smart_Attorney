import { fetchAiBackend, proxyAiJson, requireAiBackendUser } from "../../../../lib/ai-backend"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET() {
  const user = await requireAiBackendUser()
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 })

  try {
    const [summaryRes, reportsRes] = await Promise.all([
      fetchAiBackend("/api/v1/analytics/summary", { user }),
      fetchAiBackend("/api/v1/analytics/?limit=10", { user }),
    ])

    if (!summaryRes.ok) {
      return Response.json({ error: "Unable to load analytics summary" }, { status: summaryRes.status })
    }

    const [summary, reports] = await Promise.all([
      summaryRes.json(),
      reportsRes.ok ? reportsRes.json() : [],
    ])

    return Response.json({ summary, reports })
  } catch {
    return Response.json({ error: "Unable to reach AI backend for analytics" }, { status: 503 })
  }
}

export async function POST(request) {
  const user = await requireAiBackendUser()
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 })

  const body = await request.json().catch(() => null)
  if (!body || (!body.document_id && !String(body.case_summary || "").trim() && !body.features)) {
    return Response.json(
      { error: "Provide document_id, case_summary, or features" },
      { status: 400 }
    )
  }

  return proxyAiJson("/api/v1/analytics/explain", {
    method: "POST",
    user,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
}
