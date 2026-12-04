import mongoose from "mongoose"
import { connectToDatabase } from "./db"
import Appointment, { toAppointmentItem } from "../models/Appointment"
import User from "../models/User"

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/
const SLOT_MINUTES = 30

export function isObjectId(value) {
  return mongoose.isValidObjectId(String(value || ""))
}

function text(value, max = 500) {
  return typeof value === "string" || typeof value === "number" ? String(value).trim().slice(0, max) : ""
}

export function professionalName(user) {
  if (!user) return ""
  const profile = user.profile || {}
  return text(user.name) || text(profile.fullname) || text(profile.firmname) || text(user.email, 200)
}

export function professionalImage(user) {
  if (!user) return ""
  const profile = user.profile || {}
  const value = text(profile.image || profile.photo || profile.avatar || user.image, 500)
  return /^(https?:\/\/|\/|data:image\/)/.test(value) ? value : ""
}

export async function findApprovedProfessional(id) {
  if (!isObjectId(id)) return null
  await connectToDatabase()
  return User.findOne({
    _id: String(id),
    role: { $in: ["lawyer", "firm"] },
    approvalStatus: "approved",
  }).lean()
}

function minutesFrom(value) {
  const match = TIME_PATTERN.exec(text(value, 20))
  if (!match) return null
  return Number(match[1]) * 60 + Number(match[2])
}

export function readWindows(profile, date) {
  const source = profile && typeof profile.availability === "object" && profile.availability ? profile.availability : {}
  const entry = source[DAYS[date.getUTCDay()]]
  if (!entry || typeof entry !== "object" || entry.enabled !== true) return []
  const start = minutesFrom(entry.start)
  const end = minutesFrom(entry.end)
  if (start === null || end === null || end <= start) return []
  return [{ start, end }]
}

function sameUtcDay(start, end) {
  return (
    start.getUTCFullYear() === end.getUTCFullYear() &&
    start.getUTCMonth() === end.getUTCMonth() &&
    start.getUTCDate() === end.getUTCDate()
  )
}

function withinWindows(windows, start, end) {
  if (!sameUtcDay(start, end)) return false
  if (start.getUTCSeconds() || start.getUTCMilliseconds() || end.getUTCSeconds() || end.getUTCMilliseconds()) return false
  const startMinutes = start.getUTCHours() * 60 + start.getUTCMinutes()
  const endMinutes = end.getUTCHours() * 60 + end.getUTCMinutes()
  return windows.some((window) => startMinutes >= window.start && endMinutes <= window.end && endMinutes > startMinutes)
}

function isoAtMinutes(date, minutes) {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 0, minutes, 0, 0)
  ).toISOString()
}

function overlaps(start, end, candidateStart, candidateEnd) {
  return candidateStart < end && candidateEnd > start
}

export async function getAvailability(lawyerId, date) {
  if (!isObjectId(lawyerId) || !(date instanceof Date) || !Number.isFinite(date.getTime())) return null
  const user = await findApprovedProfessional(lawyerId)
  if (!user) return null

  const windows = readWindows(user.profile || {}, date)
  const dayStart = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 0, 0, 0, 0))
  const dayEnd = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1, 0, 0, 0, 0))
  const booked = windows.length
    ? await Appointment.find({
        lawyerId: user._id.toString(),
        status: "scheduled",
        start: { $lt: dayEnd },
        end: { $gt: dayStart },
      }).lean()
    : []

  const slots = []
  for (const window of windows) {
    for (let startMinutes = window.start; startMinutes < window.end; startMinutes += SLOT_MINUTES) {
      const endMinutes = Math.min(startMinutes + SLOT_MINUTES, window.end)
      const start = isoAtMinutes(date, startMinutes)
      const end = isoAtMinutes(date, endMinutes)
      const available = !booked.some((item) => {
        const bookedStart = new Date(item.start)
        const bookedEnd = new Date(item.end)
        return (
          Number.isFinite(bookedStart.getTime()) &&
          Number.isFinite(bookedEnd.getTime()) &&
          overlaps(new Date(start), new Date(end), bookedStart, bookedEnd)
        )
      })
      slots.push({ start, end, available })
    }
  }

  return { lawyerId: user._id.toString(), date: date.toISOString().slice(0, 10), slots }
}

export async function createAppointment({ profile, lawyerId, start, end, reason = "" }) {
  const user = await findApprovedProfessional(lawyerId)
  if (!user) return { error: "Professional not found", status: 404 }
  if (String(user._id) === String(profile.id)) return { error: "You cannot book yourself", status: 403 }

  const windows = readWindows(user.profile || {}, start)
  if (!withinWindows(windows, start, end)) {
    return { error: "Requested time is outside the professional's availability", status: 400 }
  }

  await connectToDatabase()
  const conflict = await Appointment.findOne({
    status: "scheduled",
    $or: [
      { lawyerId: user._id.toString(), start: { $lt: end }, end: { $gt: start } },
      { clientId: profile.id, start: { $lt: end }, end: { $gt: start } },
    ],
  }).lean()
  if (conflict) return { error: "That time is no longer available", status: 409 }

  const professional = professionalName(user)
  const profileData = user.profile || {}
  const location = text(
    profileData.location || profileData.address || profileData.officeAddress || profileData.city,
    300
  )
  const appointment = await Appointment.create({
    clientId: String(profile.id),
    lawyerId: user._id.toString(),
    title: "",
    start,
    end,
    location,
    reason: text(reason, 1000),
    status: "scheduled",
  })

  return { appointment: toAppointmentItem(appointment, professional) }
}

export async function listAppointments(profileId) {
  await connectToDatabase()
  const records = await Appointment.find({
    $or: [{ clientId: String(profileId) }, { lawyerId: String(profileId) }],
  })
    .sort({ start: 1 })
    .limit(200)
    .lean()

  const ids = [...new Set(records.map((record) => String(record.lawyerId || "")).filter(isObjectId))]
  const users = ids.length ? await User.find({ _id: { $in: ids } }).lean() : []
  const names = new Map(users.map((user) => [user._id.toString(), professionalName(user)]))

  return records.map((record) => toAppointmentItem(record, names.get(String(record.lawyerId)) || ""))
}
