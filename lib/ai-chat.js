export function estimateTokens(value) {
  const text = typeof value === "string" ? value : JSON.stringify(value || "")
  if (!text || text === "{}" || text === "[]") return 0
  return Math.max(1, Math.ceil(text.length / 4))
}

function contentText(content) {
  if (typeof content === "string") return content
  if (!Array.isArray(content)) return ""
  return content
    .map((part) => {
      if (!part || typeof part !== "object") return ""
      if (typeof part.text === "string") return part.text
      if (typeof part.content === "string") return part.content
      return ""
    })
    .join("\n")
}

export async function completeChat({ prompt, config, system, messages }) {
  const instructions = String(system || "You are a helpful assistant.")
  const requestMessages = Array.isArray(messages) && messages.length
    ? messages
    : [
        { role: "system", content: instructions },
        { role: "user", content: String(prompt || "") },
      ]
  const inputEstimate = requestMessages.map((message) => contentText(message?.content)).join("\n")

  try {
    const response = await fetch(`${config.apiBase}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: config.model,
        messages: requestMessages,
        temperature: 0.2,
      }),
    })
    const data = await response.json().catch(() => null)
    if (!response.ok) {
      const error = String(data?.error?.message || `AI request failed with ${response.status}`)
      const inputTokens = Number(data?.usage?.prompt_tokens) || estimateTokens(inputEstimate)
      return { text: "", usedAI: false, error, model: config.model, messages: requestMessages.length, inputTokens, outputTokens: 0, totalTokens: inputTokens }
    }
    const text = String(data?.choices?.[0]?.message?.content || "")
    const inputTokens = Number(data?.usage?.prompt_tokens) || estimateTokens(inputEstimate)
    const outputTokens = Number(data?.usage?.completion_tokens) || estimateTokens(text)
    const totalTokens = Number(data?.usage?.total_tokens) || inputTokens + outputTokens
    return {
      text,
      usedAI: Boolean(text.trim()),
      error: text.trim() ? "" : "The AI model returned an empty response",
      model: String(data?.model || config.model),
      messages: requestMessages.length,
      inputTokens,
      outputTokens,
      totalTokens,
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "AI request failed"
    const inputTokens = estimateTokens(inputEstimate)
    return { text: "", usedAI: false, error: message, model: config.model, messages: requestMessages.length, inputTokens, outputTokens: 0, totalTokens: inputTokens }
  }
}
