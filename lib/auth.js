import { getServerSession } from "next-auth"
import { authOptions } from "./auth-options"

export async function getSession() {
  return getServerSession(authOptions)
}

export async function isAdmin() {
  const session = await getServerSession(authOptions)
  return session?.user?.role === "admin"
}
