import { fetchAiBackend, proxyAiJson, requireAiBackendUser } from "../../../../../lib/ai-backend"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(_request, context) {
  const user = await requireAiBackendUser()
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 })

  const { id } = await context.params
  if (!id) return Response.json({ error: "Missing document id" }, { status: 400 })

  try {
    const [docRes, chunksRes, entitiesRes, analysisRes] = await Promise.all([
      fetchAiBackend(`/api/v1/documents/${encodeURIComponent(id)}`, { user }),
      fetchAiBackend(`/api/v1/documents/${encodeURIComponent(id)}/chunks`, { user }),
      fetchAiBackend(`/api/v1/documents/${encodeURIComponent(id)}/entities`, { user }),
      fetchAiBackend(`/api/v1/documents/${encodeURIComponent(id)}/analysis`, { user }),
    ])

    if (!docRes.ok) {
      const err = await docRes.json().catch(() => ({}))
      return Response.json(
        { error: err?.detail || "Document not found" },
        { status: docRes.status }
      )
    }

    const [document, chunks, entities, analysis] = await Promise.all([
      docRes.json(),
      chunksRes.ok ? chunksRes.json() : [],
      entitiesRes.ok ? entitiesRes.json() : [],
      analysisRes.ok ? analysisRes.json() : null,
    ])

    return Response.json({ document, chunks, entities, analysis })
  } catch {
    return Response.json({ error: "Unable to load document details from AI backend." }, { status: 503 })
  }
}

export async function DELETE(_request, context) {
  const user = await requireAiBackendUser()
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 })

  const { id } = await context.params
  if (!id) return Response.json({ error: "Missing document id" }, { status: 400 })

  return proxyAiJson(`/api/v1/documents/${encodeURIComponent(id)}`, { method: "DELETE", user })
}
