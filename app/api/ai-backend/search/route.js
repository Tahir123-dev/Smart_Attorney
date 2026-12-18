import { proxyAiJson, requireAiBackendUser } from "../../../../lib/ai-backend"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function POST(request) {
  const user = await requireAiBackendUser()
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 })

  const body = await request.json().catch(() => null)
  if (!body?.query || !String(body.query).trim()) {
    return Response.json({ error: "query is required" }, { status: 400 })
  }

  return proxyAiJson("/api/v1/search/", {
    method: "POST",
    user,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      query: String(body.query).trim(),
      jurisdiction: body.jurisdiction || null,
      doc_type: body.doc_type || null,
      top_k: Number(body.top_k || 10),
    }),
  })
}
