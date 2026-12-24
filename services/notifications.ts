import { Notification } from "scripting"
import type { AppSettings, SimPlan } from "../models"
import {
  epochDayToDateString,
  epochDayToLocalDate,
  formatHumanDate,
  formatMaskedPhoneNumber,
  localDateToEpochDay,
  parseCalendarDayToEpochDay,
} from "../utils"

const THREAD_IDENTIFIER = "esim.manager.expiration"
const MAX_SCHEDULED_NOTIFICATIONS = 60
const LOOKAHEAD_DAYS = 400

interface CandidateReminder {
  dedupeKey: string
  plan: SimPlan
  triggerDate: Date
  expiryEpochDay: number
  offsetDays: number
}

let syncChain: Promise<NotificationSyncSummary> = Promise.resolve({
  scheduledCount: 0,
  cancelledCount: 0,
})

export interface NotificationSyncSummary {
  scheduledCount: number
  cancelledCount: number
}

function buildReminderCopy(
  plan: SimPlan,
  expiryEpochDay: number,
  offsetDays: number
): { title: string; subtitle: string; body: string } {
  const maskedPhone = formatMaskedPhoneNumber(plan, "compact")
  const actionNoun = plan.autoRenew ? "renewal" : "expiration"
  const expiryFormatted = formatHumanDate(expiryEpochDay, true)

  let title: string
  let body: string

  if (offsetDays === 0) {
    title = plan.autoRenew
      ? `${plan.flag} ${plan.name} Renews Today`
      : `${plan.flag} ${plan.name} Expires Today`
    body = plan.autoRenew
      ? `${maskedPhone} reaches its projected ${plan.periodDays}-day cycle boundary today (${expiryFormatted}).`
      : `${maskedPhone} expires today (${expiryFormatted}). Renew or top up to keep your line active.`
  } else if (offsetDays === 1) {
    title = `${plan.flag} ${plan.name} — 1 Day Before ${plan.autoRenew ? "Renewal" : "Expiration"}`
    body = `${maskedPhone} is scheduled for ${actionNoun} tomorrow (${expiryFormatted}).`
  } else {
    title = `${plan.flag} ${plan.name} — ${offsetDays} Days Left`
    body = `${maskedPhone} reaches ${actionNoun} on ${expiryFormatted}.`
  }

  return {
    title,
    subtitle: maskedPhone,
    body,
  }
}

function collectCandidateReminders(
  plans: readonly SimPlan[],
  settings: AppSettings,
  now: Date
): CandidateReminder[] {
  if (!settings.notificationsEnabled || settings.reminderIntervalsDays.length === 0) {
    return []
  }

  const todayEpoch = localDateToEpochDay(now)
  const horizonEpoch = todayEpoch + LOOKAHEAD_DAYS
  const uniqueOffsets = Array.from(
    new Set(
      settings.reminderIntervalsDays
        .map((d) => Math.trunc(d))
        .filter((d) => d >= 0 && d <= 365)
    )
  ).sort((a, b) => b - a)

  const candidates: CandidateReminder[] = []
  const seenKeys = new Set<string>()

  for (const plan of plans) {
    if (!plan.notificationEnabled) continue
    if (!plan.startDay.trim() || plan.periodDays < 1) continue

    const startEpoch = parseCalendarDayToEpochDay(plan.startDay)
    if (startEpoch === null) continue

    const period = plan.periodDays
    const elapsed = todayEpoch - startEpoch

    const firstCycleIndex =
      plan.autoRenew && elapsed >= 0 ? Math.floor(elapsed / period) : 0
    // For auto-renewing plans, schedule both current cycle and subsequent cycle(s) within horizon
    const maxCycles = plan.autoRenew ? 4 : 1

    for (let c = 0; c < maxCycles; c += 1) {
      const cycleIndex = firstCycleIndex + c
      const expiryEpoch = startEpoch + (cycleIndex + 1) * period
      if (expiryEpoch < todayEpoch) continue
      if (expiryEpoch - 365 > horizonEpoch) break

      for (const offsetDays of uniqueOffsets) {
        // Skip offsets longer than a recurring plan's own cycle length to avoid overlapping previous cycle noise
        if (plan.autoRenew && c > 0 && offsetDays >= period) continue

        const reminderEpoch = expiryEpoch - offsetDays
        if (reminderEpoch < todayEpoch || reminderEpoch > horizonEpoch) continue

        const triggerDate = epochDayToLocalDate(reminderEpoch)
        triggerDate.setHours(settings.reminderHour, settings.reminderMinute, 0, 0)

        if (triggerDate.getTime() <= now.getTime()) continue

        const expiryStr = epochDayToDateString(expiryEpoch)
        const dedupeKey = `${plan.id}::${expiryStr}::${offsetDays}`
        if (seenKeys.has(dedupeKey)) continue
        seenKeys.add(dedupeKey)

        candidates.push({
          dedupeKey,
          plan,
          triggerDate,
          expiryEpochDay: expiryEpoch,
          offsetDays,
        })
      }
    }
  }

  candidates.sort((a, b) => a.triggerDate.getTime() - b.triggerDate.getTime())
  return candidates.slice(0, MAX_SCHEDULED_NOTIFICATIONS)
}

async function performNotificationSync(
  plans: readonly SimPlan[],
  settings: AppSettings,
  now: Date
): Promise<NotificationSyncSummary> {
  let cancelledCount = 0
  try {
    const existing = await Notification.getAllPendingsOfCurrentScript()
    cancelledCount = existing.length
    await Notification.removeAllPendingsOfCurrentScript()
  } catch {
    // Notification permission may not yet be granted or available in current host
  }

  const candidates = collectCandidateReminders(plans, settings, now)
  if (candidates.length === 0) {
    return { scheduledCount: 0, cancelledCount }
  }

  let scheduledCount = 0
  for (const item of candidates) {
    try {
      const { title, subtitle, body } = buildReminderCopy(
        item.plan,
        item.expiryEpochDay,
        item.offsetDays
      )
      const components = new DateComponents({
        year: item.triggerDate.getFullYear(),
        month: item.triggerDate.getMonth() + 1,
        day: item.triggerDate.getDate(),
        hour: item.triggerDate.getHours(),
        minute: item.triggerDate.getMinutes(),
        second: 0,
      })
      const trigger = new CalendarNotificationTrigger({
        dateMatching: components,
        repeats: false,
      })

      const ok = await Notification.schedule({
        title,
        subtitle,
        body,
        threadIdentifier: THREAD_IDENTIFIER,
        iconImageData: {
          systemImage: "simcard.fill",
          color: item.offsetDays <= 3 ? "systemOrange" : "systemBlue",
        },
        userInfo: {
          app: "esim.manager",
          planId: item.plan.id,
          expiryDate: epochDayToDateString(item.expiryEpochDay),
          offsetDays: item.offsetDays,
        },
        trigger,
      })
      if (ok) {
        scheduledCount += 1
      }
    } catch {
      // Stop scheduling loop if user declined notification permissions
      break
    }
  }

  return { scheduledCount, cancelledCount }
}

/**
 * Serialized notification rescheduler: clears all pending reminders of this script
 * (including any deleted SIMs or outdated cycle dates) and schedules deduplicated reminders.
 */
export function syncExpirationNotifications(
  plans: readonly SimPlan[],
  settings: AppSettings,
  now: Date = new Date()
): Promise<NotificationSyncSummary> {
  const next = syncChain.then(
    () => performNotificationSync(plans, settings, now),
    () => performNotificationSync(plans, settings, now)
  )
  syncChain = next
  return next
}

export function formatReminderIntervalsSummary(settings: AppSettings): string {
  if (!settings.notificationsEnabled || settings.reminderIntervalsDays.length === 0) {
    return "Off"
  }
  const sorted = [...settings.reminderIntervalsDays].sort((a, b) => b - a)
  const parts = sorted.map((d) => (d === 0 ? "Day of" : `${d}d`))
  const hh = String(settings.reminderHour).padStart(2, "0")
  const mm = String(settings.reminderMinute).padStart(2, "0")
  return `${parts.join(", ")} · ${hh}:${mm}`
}
