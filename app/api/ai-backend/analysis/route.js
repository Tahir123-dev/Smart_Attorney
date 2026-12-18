import { proxyAiJson, requireAiBackendUser } from "../../../../lib/ai-backend"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function POST(request) {
  const user = await requireAiBackendUser()
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 })

  const body = await request.json().catch(() => null)
  const summary = typeof body?.case_summary === "string" ? body.case_summary.trim() : ""
  if (Boolean(body?.document_id) === Boolean(summary) || summary.length > 25000) {
    return Response.json({ error: "Choose one document or describe your case in 25,000 characters or fewer." }, { status: 400 })
  }

  return proxyAiJson("/api/v1/analysis/", {
    method: "POST",
    user,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(summary ? { case_summary: summary } : { document_id: body.document_id }),
  })
}
