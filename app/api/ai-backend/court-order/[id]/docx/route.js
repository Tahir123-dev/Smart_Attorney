import { fetchAiBackend, requireAiBackendUser } from "../../../../../../lib/ai-backend"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(_request, context) {
  const user = await requireAiBackendUser()
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 })

  const { id } = await context.params
  if (!id) return Response.json({ error: "Missing reply id" }, { status: 400 })

  try {
    const response = await fetchAiBackend(`/api/v1/court-order/${encodeURIComponent(id)}/docx`, { user })
    if (!response.ok) {
      return Response.json({ error: "Unable to export DOCX" }, { status: response.status })
    }
    const bytes = await response.arrayBuffer()
    return new Response(bytes, {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "Content-Disposition": `attachment; filename="court-order-reply-${id.slice(0, 8)}.docx"`,
        "Cache-Control": "no-store",
      },
    })
  } catch {
    return Response.json({ error: "Unable to reach AI backend for DOCX export" }, { status: 503 })
  }
}
