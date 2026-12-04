import mongoose from "mongoose"
import { getServerSession } from "next-auth/next"
import { authOptions } from "./auth-options"
import { connectToDatabase } from "./db"
import { normalizeEmail } from "./otp"
import User from "../models/User"

function roleFromValue(value) {
  const normalized = String(value || "").toLowerCase()
  if (["lawyer", "firm", "admin"].includes(normalized)) return "lawyer"
  return "client"
}

function imageFrom(value) {
  const image = typeof value === "string" ? value.trim() : ""
  if (!image || image.length > 500) return ""
  if (/^\/assets\/[^\s]+$/i.test(image) || /^https?:\/\/[^\s]+$/i.test(image) || /^data:image\/(png|jpeg|jpg|webp|gif);base64,[^\s]+$/i.test(image)) return image
  return ""
}

export async function getChatProfile(request) {
  const requestedRole = roleFromValue(
    request?.nextUrl?.searchParams?.get("role") || request?.headers?.get?.("x-chat-role") || ""
  )

  try {
    const session = await getServerSession(authOptions)
    const sessionUser = session?.user
    if (!sessionUser?.email && !sessionUser?.id) return null

    const sessionRole = roleFromValue(sessionUser.role)
    const role = requestedRole === "lawyer" && sessionRole === "lawyer" ? "lawyer" : sessionRole
    return {
      id: String(sessionUser.id || normalizeEmail(sessionUser.email)),
      name: sessionUser.name || (role === "lawyer" ? "Counsel" : "Client"),
      role,
      initials: (sessionUser.name || "SA")
        .split(" ")
        .map((part) => part[0])
        .slice(0, 2)
        .join("")
        .toUpperCase(),
      email: sessionUser.email || "",
      demo: false,
    }
  } catch {
    return null
  }
}

export async function findChatPeer(profile, peerId) {
  if (!profile || !mongoose.isValidObjectId(String(peerId || ""))) return null

  try {
    await connectToDatabase()
    const user = await User.findById(String(peerId)).lean()
    if (!user || normalizeEmail(user.email) === normalizeEmail(profile.email)) return null

    const myRole = profile.role === "client" ? "client" : "lawyer"
    const peerRole = ["user", "client"].includes(user.role)
      ? "client"
      : ["lawyer", "firm"].includes(user.role)
        ? "lawyer"
        : ""
    if (!peerRole || peerRole === myRole) return null
    if (peerRole === "lawyer" && user.approvalStatus !== "approved") return null

    const userProfile = user.profile || {}
    return {
      id: user._id.toString(),
      name: user.name || user.email,
      email: user.email,
      role: peerRole,
      firmName: userProfile.firmName || userProfile.firmname || "",
      image: imageFrom(userProfile.image || userProfile.photo || userProfile.avatar || user.image),
    }
  } catch {
    return null
  }
}
