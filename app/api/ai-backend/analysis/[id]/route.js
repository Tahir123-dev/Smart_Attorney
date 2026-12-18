import { proxyAiJson, requireAiBackendUser } from "../../../../../lib/ai-backend"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(_request, context) {
  const user = await requireAiBackendUser()
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 })

  const { id } = await context.params
  if (!id) return Response.json({ error: "Missing analysis id" }, { status: 400 })

  return proxyAiJson(`/api/v1/analysis/${encodeURIComponent(id)}`, { user })
}
