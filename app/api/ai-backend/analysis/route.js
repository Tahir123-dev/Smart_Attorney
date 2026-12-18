import { proxyAiJson, requireAiBackendUser } from "../../../../lib/ai-backend"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function POST(request) {
  const user = await requireAiBackendUser()
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 })

  const body = await request.json().catch(() => null)
  if (!body?.document_id) {
    return Response.json({ error: "document_id is required" }, { status: 400 })
  }

  return proxyAiJson("/api/v1/analysis/", {
    method: "POST",
    user,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ document_id: body.document_id }),
  })
}
