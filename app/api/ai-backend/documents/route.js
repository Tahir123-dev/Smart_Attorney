import { fetchAiBackend, extractFastApiError, proxyAiJson, requireAiBackendUser } from "../../../../lib/ai-backend"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(request) {
  const user = await requireAiBackendUser()
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 })

  const limit = Number(request?.nextUrl?.searchParams?.get("limit") || 25)
  const page = Number(request?.nextUrl?.searchParams?.get("page") || 1)
  return proxyAiJson(`/api/v1/documents/?limit=${Math.min(100, Math.max(1, limit))}&page=${Math.max(1, page)}`, { user })
}

export async function POST(request) {
  const user = await requireAiBackendUser()
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 })

  try {
    const formData = await request.formData()
    const file = formData.get("file")
    if (!file) {
      return Response.json({ error: "No file provided" }, { status: 400 })
    }

    const forward = new FormData()
    forward.append("file", file, file.name || "document.pdf")

    const response = await fetchAiBackend("/api/v1/documents/upload", {
      method: "POST",
      body: forward,
      user,
      timeoutMs: 60000,
    })

    const data = await response.json().catch(() => null)
    if (!response.ok) {
      return Response.json(
        { error: extractFastApiError(data, "Upload failed") },
        { status: response.status }
      )
    }
    return Response.json(data, { status: 201 })
  } catch {
    return Response.json(
      { error: "Unable to upload document to AI backend." },
      { status: 503 }
    )
  }
}
