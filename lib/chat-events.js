import { randomUUID } from "node:crypto"
import { createClient } from "@redis/client"
import { invalidateConversationCache } from "./chat-cache.js"

import { changeAction, closeLocal, deliver, validChannel } from "./chat-events-core.mjs"
export { chatChannels, subscribeChat } from "./chat-events-core.mjs"

const globalForChat = globalThis

// Redis carries only the channel ID and the type of change. Recipients
// reload messages through the authenticated conversation endpoint.
const topic = "smart-attorney:chat:v1"

function receiveNotice(raw, origin) {
  let notice
  try { notice = JSON.parse(raw) } catch { return }
  if (!notice || notice.origin === origin || !validChannel(notice.channel)) return
  const { channel, action } = notice
  if (action === "close") return closeLocal([channel])
  if (action === "refresh" && channel.startsWith("conv:")) {
    void invalidateConversationCache(channel.slice(5)).catch(() => {})
    deliver(channel, "refresh", {})
  } else if (action === "notification" && channel.startsWith("user:")) {
    deliver(channel, "notification", {})
  }
}

function relay() {
  const url = process.env.CHAT_REDIS_URL
  if (!url) return null
  if (globalForChat.__smartAttorneyChatRelay) return globalForChat.__smartAttorneyChatRelay

  try {
    const origin = randomUUID()
    const publisher = createClient({ url, disableOfflineQueue: true, socket: { connectTimeout: 1500 } })
    const subscriber = publisher.duplicate()
    // Keep local streams and polling available during a Redis outage.
    for (const client of [publisher, subscriber]) {
      client.on("error", () => {})
    }
    const ready = Promise.all([
      publisher.connect(),
      subscriber.connect().then(() => subscriber.subscribe(topic, (raw) => receiveNotice(raw, origin))),
    ]).catch(() => {})
    globalForChat.__smartAttorneyChatRelay = { origin, publisher, ready }
    return globalForChat.__smartAttorneyChatRelay
  } catch {
    return null
  }
}

export async function prepareChatRelay() {
  const bus = relay()
  if (!bus) return
  let timer
  try {
    await Promise.race([bus.ready, new Promise((resolve) => { timer = setTimeout(resolve, 800) })])
  } finally {
    clearTimeout(timer)
  }
}

async function signal(channel, action) {
  if (!validChannel(channel)) return
  const bus = relay()
  if (!bus) return
  if (!bus.publisher.isReady) await prepareChatRelay()
  if (bus.publisher.isReady) {
    await bus.publisher.publish(topic, JSON.stringify({ origin: bus.origin, channel, action }))
  }
}

export function publishChat(channel, event, payload) {
  deliver(channel, event, payload)
  void signal(channel, changeAction(event)).catch(() => {})
}

export function closeChatChannels(channels) {
  closeLocal(channels)
  for (const name of new Set(channels)) void signal(name, "close").catch(() => {})
}
