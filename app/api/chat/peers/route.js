import { findChatPeer, getChatProfile } from "../../../../lib/chat-auth"
import { connectToDatabase } from "../../../../lib/db"
import User from "../../../../models/User"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(request) {
  const me = await getChatProfile(request)
  if (!me) {
    return Response.json({ error: "Unauthorized" }, { status: 401 })
  }

  try {
    await connectToDatabase()
    const filter = { email: { $ne: me.email } }
    if (me.role === "client") {
      filter.role = { $in: ["lawyer", "firm"] }
      filter.approvalStatus = "approved"
    } else {
      filter.role = { $in: ["user", "client"] }
    }

    const users = await User.find(filter).sort({ name: 1 }).limit(200).lean()
    const peers = (
      await Promise.all(users.map((user) => findChatPeer(me, user._id.toString())))
    ).filter(Boolean)
    return Response.json({ peers })
  } catch {
    return Response.json({ error: "Unable to load contacts" }, { status: 500 })
  }
}
