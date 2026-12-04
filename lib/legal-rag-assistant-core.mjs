export function hasAiMention(text) {
  return /(^|\s)@ai\b/i.test(String(text || ""))
}

export function extractAiPrompt(text) {
  const raw = String(text || "").trim()
  if (!raw) return ""
  const stripped = raw.replace(/(^|\s)@ai\b[:,\s-]*/gi, " ").replace(/\s+/g, " ").trim()
  return stripped || raw
}

export function buildGroundedSystemPrompt(basePrompt, ragHits = []) {
  const base = String(basePrompt || "").trim()
  if (!Array.isArray(ragHits) || ragHits.length === 0) return base

  const refs = ragHits
    .slice(0, 4)
    .map((hit, idx) => {
      const citation = hit.citation || `Authority ${idx + 1}`
      const jurisdiction = hit.jurisdiction || "PK"
      const title = hit.title ? ` — ${hit.title}` : ""
      const snippet = String(hit.snippet || hit.content || "").slice(0, 260)
      return `${idx + 1}. [${jurisdiction}] ${citation}${title}: ${snippet}`
    })
    .join("\n")

  return (
    `${base}\n\n` +
    `[Verified Pakistani Legal Corpus]\n` +
    `Use these retrieved statutory/case authorities when relevant and do NOT invent unverified citations:\n${refs}`
  )
}

export function buildOfflineRagReply(query, ragHits = []) {
  if (!Array.isArray(ragHits) || ragHits.length === 0) {
    return (
      `Legal AI (corpus mode): No specific statutory authority matched "${String(query || "").slice(0, 120)}". ` +
      `For full conversational answers, configure AI_API_KEY in .env.local, or open the Legal AI suite tab to upload and analyze a document.`
    )
  }

  const lines = ragHits.slice(0, 3).map((hit) => {
    const snippet = String(hit.snippet || hit.content || "").slice(0, 220)
    return `• **${hit.citation}** (${hit.jurisdiction || "PK"} — ${hit.doc_type || "LAW"}): ${snippet}`
  })

  return (
    `Legal AI (grounded from Pakistani Legal Corpus):\n${lines.join("\n")}\n\n` +
    `Note: Informational reference only, not formal legal advice. Set AI_API_KEY in .env.local for full conversational LLM responses.`
  )
}
