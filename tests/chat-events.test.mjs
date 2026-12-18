import test from "node:test"
import assert from "node:assert/strict"
import { changeAction, chatChannels, closeLocal, deliver, subscribeChat, validChannel } from "../lib/chat-events-core.mjs"

test("chat isolates channels, deduplicates subscriptions and cleans up closed streams", () => {
  const conversation = chatChannels.conversation("a")
  const user = chatChannels.user("b")
  const packets = []
  let closed = false
  const controller = {
    enqueue: (bytes) => packets.push(new TextDecoder().decode(bytes)),
    close: () => { closed = true },
  }
  const unsubscribe = subscribeChat([conversation, user, conversation], controller)
  deliver(chatChannels.conversation("other"), "message_new", {})
  deliver(conversation, "message_new", { id: 1 })
  deliver(user, "notification", { id: 2 })
  assert.equal(packets.length, 2)
  assert.match(packets[0], /^event: message_new/)
  assert.match(packets[1], /^event: notification/)
  closeLocal([conversation])
  assert.ok(closed)
  unsubscribe()
  deliver(user, "notification", { id: 3 })
  assert.equal(packets.length, 2)
})


test("remote signals use opaque IDs and ask recipients to reload through the authenticated API", () => {
  assert.equal(validChannel("conv:fa9808bad001daeed0012345"), true)
  assert.equal(validChannel("user:lawyer@example.org"), false)
  assert.equal(validChannel("other:fa9808bad001daeed0012345"), false)
  assert.equal(changeAction("message_new"), "refresh")
  assert.equal(changeAction("notification"), "notification")
})
