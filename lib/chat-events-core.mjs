const globalForChat = globalThis

function store() {
  if (!globalForChat.__smartAttorneyChatStreams) {
    globalForChat.__smartAttorneyChatStreams = new Map()
  }
  return globalForChat.__smartAttorneyChatStreams
}

export const chatChannels = {
  conversation: (conversationId) => `conv:${conversationId}`,
  user: (profileId) => `user:${profileId}`,
}

export function subscribeChat(channels, controller) {
  const registry = store()
  const names = [...new Set(channels.filter(Boolean))]

  for (const name of names) {
    if (!registry.has(name)) registry.set(name, new Set())
    registry.get(name).add(controller)
  }

  return () => {
    for (const name of names) {
      const subscribers = registry.get(name)
      if (!subscribers) continue
      subscribers.delete(controller)
      if (!subscribers.size) registry.delete(name)
    }
  }
}

export function deliver(channel, event, payload) {
  const subscribers = store().get(channel)
  if (!subscribers || !subscribers.size) return

  const packet = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`
  for (const controller of subscribers) {
    try {
      controller.enqueue(new TextEncoder().encode(packet))
    } catch {
      subscribers.delete(controller)
    }
  }
}

export function closeLocal(channels) {
  const registry = store()
  for (const name of [...new Set(channels.filter(Boolean))]) {
    const subscribers = registry.get(name)
    if (!subscribers) continue
    for (const controller of subscribers) {
      try {
        controller.close()
      } catch {}
    }
    registry.delete(name)
  }
}

export const validChannel = (name) => typeof name === "string" && /^(conv|user):[a-f0-9]{24}$/i.test(name)

export function changeAction(event) {
  return event === "notification" ? "notification" : "refresh"
}
