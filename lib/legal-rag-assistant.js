import { fetchAiBackend } from "./ai-backend-core.mjs"
import {
  buildGroundedSystemPrompt,
  buildOfflineRagReply,
  extractAiPrompt,
  hasAiMention,
} from "./legal-rag-assistant-core.mjs"

export {
  buildGroundedSystemPrompt,
  buildOfflineRagReply,
  extractAiPrompt,
  hasAiMention,
}

export async function fetchRagAuthorities(query, topK = 3) {
  const cleaned = String(query || "").trim()
  if (!cleaned) return []

  try {
    const response = await fetchAiBackend("/api/v1/search/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: cleaned.slice(0, 500), top_k: topK }),
      timeoutMs: 3000,
    })
    if (!response.ok) return []
    const data = await response.json().catch(() => null)
    return Array.isArray(data) ? data : []
  } catch {
    return []
  }
}
