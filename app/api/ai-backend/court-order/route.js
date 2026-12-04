import { proxyAiJson, requireAiBackendUser } from "../../../../lib/ai-backend"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET() {
  const user = await requireAiBackendUser()
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 })

  return proxyAiJson("/api/v1/court-order/")
}

export async function POST(request) {
  const user = await requireAiBackendUser()
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 })

  const body = await request.json().catch(() => null)
  if (!body || (!body.document_id && !String(body.order_text || "").trim())) {
    return Response.json(
      { error: "Provide either document_id or order_text" },
      { status: 400 }
    )
  }

  return proxyAiJson("/api/v1/court-order/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
}
