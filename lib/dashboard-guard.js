import { getServerSession } from "next-auth/next"
import { redirect } from "next/navigation"
import { authOptions } from "./auth-options"
import { isAdminEmail } from "./admin"
import { normalizeRole } from "./auth-intent"

export async function requireDashboardSession(expected) {
  const session = await getServerSession(authOptions)
  const user = session?.user
  if (!user) redirect("/login")

  const role = normalizeRole(user.role)
  if (user.mustSetup) redirect("/setup-password")

  if (expected === "admin") {
    if (role !== "admin" && !isAdminEmail(user.email)) redirect("/login")
    return user
  }

  if (expected === "client") {
    if (role === "admin" || isAdminEmail(user.email)) redirect("/admin-panel")
    if (role === "lawyer" || role === "firm") redirect("/lawyer-dashboard")
    return user
  }

  if (role === "admin" || isAdminEmail(user.email)) redirect("/admin-panel")
  if (role !== "lawyer" && role !== "firm") redirect("/client-dashboard")
  if (user.onboardingComplete === false) redirect(`/onboarding-${role === "firm" ? "firm" : "lawyer"}`)
  if (user.approvalStatus && user.approvalStatus !== "approved") {
    redirect(`/pending?type=${encodeURIComponent(role)}${user.approvalStatus === "rejected" ? "&rejected=1" : ""}`)
  }
  return user
}
