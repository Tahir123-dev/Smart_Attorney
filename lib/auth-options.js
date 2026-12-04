import GoogleProvider from "next-auth/providers/google"
import CredentialsProvider from "next-auth/providers/credentials"
import { cookies } from "next/headers"
import { connectToDatabase } from "./db"
import { getTotpSecret, isTotpCookieValid, TOTP_COOKIE } from "./totp"
import { isAdminEmail, verifyAdminPassword } from "./admin"
import { verifyPassword } from "./password"
import { hashOtpCode, isValidEmail, normalizeEmail } from "./otp"
import {
  inferOnboardingComplete,
  isProfessionalRole,
  normalizeRole,
  readAuthIntent,
  safeRedirectUrl,
} from "./auth-intent"
import OtpCode from "../models/OtpCode"
import User from "../models/User"

export const authOptions = {
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID || "",
      clientSecret: process.env.GOOGLE_CLIENT_SECRET || "",
    }),
    CredentialsProvider({
      id: "admin-password",
      name: "Admin password",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        const email = normalizeEmail(credentials?.email)
        if (!isAdminEmail(email)) return null
        if (!verifyAdminPassword(credentials?.password, process.env.ADMIN_PASSWORD_HASH)) return null

        try {
          await connectToDatabase()
          const user = await User.findOneAndUpdate(
            { email },
            { $set: { role: "admin", name: "Smart Attorney Admin" } },
            { upsert: true, new: true, setDefaultsOnInsert: true }
          )
          return {
            id: user._id.toString(),
            email: user.email,
            name: user.name,
            role: "admin",
            onboardingComplete: true,
          }
        } catch {
          return null
        }
      },
    }),
    CredentialsProvider({
      id: "password",
      name: "Email and password",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        const email = normalizeEmail(credentials?.email)
        const password = String(credentials?.password || "")
        if (!isValidEmail(email) || !password) return null

        try {
          await connectToDatabase()
          const user = await User.findOne({ email }).lean()
          if (!user?.passwordHash || !verifyPassword(password, user.passwordHash)) return null

          return {
            id: user._id.toString(),
            email: user.email,
            name: user.name || "",
            role: user.role || "user",
            mustSetup: !!user.mustSetup,
            onboardingComplete: inferOnboardingComplete(user),
          }
        } catch {
          return null
        }
      },
    }),
    CredentialsProvider({
      id: "otp",
      name: "Email verification code",
      credentials: {
        email: { label: "Email", type: "email" },
        code: { label: "Verification code", type: "text" },
        name: { label: "Name", type: "text" },
        role: { label: "Role", type: "text" },
        flow: { label: "Flow", type: "text" },
      },
      async authorize(credentials) {
        const email = normalizeEmail(credentials?.email)
        const code = String(credentials?.code || "").replace(/\D/g, "")
        const flow = String(credentials?.flow || "")
        if (!isValidEmail(email) || code.length !== 6) return null

        try {
          await connectToDatabase()
          const record = await OtpCode.findOne({
            email,
            used: false,
            expiresAt: { $gt: new Date() },
          }).sort({ createdAt: -1 })
          if (!record) return null
          if (record.flow && flow && record.flow !== flow) return null

          if (record.codeHash !== hashOtpCode(email, code)) {
            record.attempts += 1
            if (record.attempts >= 5) record.used = true
            await record.save()
            return null
          }

          record.used = true
          await record.save()

          if (flow === "reset") {
            const user = await User.findOne({ email }).lean()
            if (!user) return null
            return {
              id: user._id.toString(),
              email: user.email,
              name: user.name,
              role: user.role,
              mustSetup: !!user.mustSetup,
              onboardingComplete: inferOnboardingComplete(user),
            }
          }

          const requestedRole = isAdminEmail(email)
            ? "admin"
            : ["client", "lawyer", "firm"].includes(credentials?.role)
              ? credentials.role
              : record.role || "client"
          const role = requestedRole === "client" ? "user" : requestedRole
          const name = String(credentials?.name || record.name || "").trim()
          const update = { email, role }
          if (name) update.name = name
          if (flow === "register" && !isAdminEmail(email)) {
            update.mustSetup = true
            update.onboardingComplete = isProfessionalRole(role) ? false : true
          }
          if (isProfessionalRole(role)) update.approvalStatus = "pending"

          const user = await User.findOneAndUpdate(
            { email },
            { $set: update, $setOnInsert: { googleId: "", image: "" } },
            { upsert: true, new: true }
          )

          return {
            id: user._id.toString(),
            email: user.email,
            name: user.name,
            role: user.role,
            mustSetup: !!user.mustSetup,
            onboardingComplete: inferOnboardingComplete(user),
          }
        } catch {
          return null
        }
      },
    }),
  ],
  pages: {
    signIn: "/login",
    error: "/login",
  },
  callbacks: {
    async signIn({ user, account }) {
      if (!user?.email) {
        return false
      }

      let intent = {}
      if (account?.provider === "google") {
        intent = await readAuthIntent()
        const secret = getTotpSecret()
        const store = await cookies()
        if (!secret || !isTotpCookieValid(secret, store.get(TOTP_COOKIE)?.value)) {
          return false
        }
      }

      try {
        await connectToDatabase()
        const email = user.email.toLowerCase()
        const existing = await User.findOne({ email }).lean()
        const requestedRole = normalizeRole(intent.role)
        const role = isAdminEmail(email) ? "admin" : existing?.role || requestedRole || "user"
        const update = {
          googleId: user.id || "",
          image: user.image || "",
          role,
        }
        if (!existing?.name && user.name) update.name = user.name
        if (!existing || !existing.passwordHash || !existing.name) update.mustSetup = true
        const profileComplete = !!existing?.profile && Object.keys(existing.profile).length > 0
        update.onboardingComplete = inferOnboardingComplete({ ...(existing || {}), email, role })
        if (isProfessionalRole(role) && !profileComplete) update.approvalStatus = "pending"
        await User.findOneAndUpdate(
          { email },
          { $set: update },
          { upsert: true, new: true, setDefaultsOnInsert: true }
        )
      } catch {
        return false
      }

      return true
    },
    async jwt({ token, user }) {
      if (user?.email) {
        token.email = user.email.toLowerCase()
      }
      if (user) {
        token.uid = user.id
        token.role = user.role || "user"
        token.name = user.name || token.name
        if (user.mustSetup !== undefined) token.mustSetup = !!user.mustSetup
        if (user.onboardingComplete !== undefined) token.onboardingComplete = !!user.onboardingComplete
      }
      return token
    },
    async session({ session, token }) {
      if (session?.user && token.email) {
        session.user.email = token.email

        try {
          await connectToDatabase()
          const dbUser = await User.findOne({ email: token.email }).lean()
          session.user.id = dbUser?._id?.toString() || token.uid || token.sub || ""
          session.user.name = dbUser?.name || token.name || session.user.name || ""
          session.user.image = dbUser?.image || session.user.image || ""
          session.user.role = dbUser?.role || token.role || "user"
          session.user.mustSetup = dbUser ? !!dbUser.mustSetup : !!token.mustSetup
          session.user.onboardingComplete = dbUser
            ? inferOnboardingComplete(dbUser)
            : typeof token.onboardingComplete === "boolean"
              ? token.onboardingComplete
              : inferOnboardingComplete({ role: token.role })
          session.user.approvalStatus = dbUser?.approvalStatus || "approved"
          session.user.profile = dbUser?.profile || {}
        } catch {
          session.user.id = token.uid || token.sub || ""
          session.user.role = token.role || "user"
          session.user.onboardingComplete =
            typeof token.onboardingComplete === "boolean"
              ? token.onboardingComplete
              : inferOnboardingComplete({ role: token.role })
        }
      }

      return session
    },
    async redirect({ url, baseUrl }) {
      return safeRedirectUrl(url, baseUrl)
    },
  },
}
