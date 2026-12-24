import type { PlanComputedStatus, SemanticStatusTier, SimPlan } from "./models"

const MS_PER_DAY = 86_400_000
const SHORT_MONTHS: readonly string[] = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
]

/**
 * Strips all non-digits from a national phone string.
 * If the user pasted a number that starts with the prefix digits and exceeds local length,
 * callers can sanitize explicitly via `sanitizeNationalPhone`.
 */
export function cleanPhoneDigits(rawPhone: string): string {
  return rawPhone.replace(/\D/g, "")
}

export function normalizeCallingPrefix(rawPrefix: string): string {
  const trimmed = rawPrefix.trim().replace(/\s+/g, "")
  if (!trimmed) return ""
  const digits = trimmed.replace(/\D/g, "")
  if (!digits) return ""
  return `+${digits}`
}

/**
 * Returns the complete international phone number without spaces (e.g. "+85291238744"),
 * or "" if no national phone digits are configured.
 */
export function formatFullInternationalNumber(plan: Pick<SimPlan, "prefix" | "phone">): string {
  const digits = cleanPhoneDigits(plan.phone)
  if (!digits) return ""
  const prefix = normalizeCallingPrefix(plan.prefix)
  return `${prefix}${digits}`
}

/**
 * Formats and masks a SIM card's phone number for privacy in widgets and lists:
 *  - Hong Kong (+852, 8 digits): "+852 **** 8744"
 *  - United States (+1, 10 digits): "+1 870 *** 2945"
 *  - Philippines (+63, 10 digits): "+63 934 *** 1453"
 *  - Other lengths: preserves calling prefix and last 4 digits while masking middle/leading digits.
 */
export function formatMaskedPhoneNumber(
  plan: Pick<SimPlan, "prefix" | "phone">,
  emptyFallback: "compact" | "verbose" = "verbose"
): string {
  const digits = cleanPhoneDigits(plan.phone)
  const prefix = normalizeCallingPrefix(plan.prefix)

  if (!digits) {
    if (emptyFallback === "compact") {
      return prefix ? `${prefix} · Unset` : "Unset"
    }
    return prefix ? `${prefix} · No number` : "No number"
  }

  const prefixWithSpace = prefix ? `${prefix} ` : ""

  if (digits.length <= 4) {
    return `${prefixWithSpace}****`
  }

  const last4 = digits.slice(-4)

  if (prefix === "+852") {
    return `${prefixWithSpace}**** ${last4}`
  }

  if ((prefix === "+1" || prefix === "+63") && digits.length === 10) {
    return `${prefixWithSpace}${digits.slice(0, 3)} *** ${last4}`
  }

  if (prefix === "+63" && digits.length === 11 && digits.startsWith("0")) {
    const national10 = digits.slice(1)
    return `${prefixWithSpace}${national10.slice(0, 3)} *** ${last4}`
  }

  if (digits.length <= 9) {
    return `${prefixWithSpace}**** ${last4}`
  }

  if (digits.length === 10) {
    return `${prefixWithSpace}${digits.slice(0, 3)} *** ${last4}`
  }

  return `${prefixWithSpace}${digits.slice(0, 3)} **** ${last4}`
}

/**
 * Parses a strict "YYYY-MM-DD" calendar string into an integer UTC epoch day number.
 * Rejects non-existent calendar dates such as "2025-02-29" or "2026-04-31".
 */
export function parseCalendarDayToEpochDay(dateStr: string): number | null {
  const trimmed = dateStr.trim()
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed)
  if (!match) return null

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])

  if (
    !Number.isSafeInteger(year) ||
    !Number.isSafeInteger(month) ||
    !Number.isSafeInteger(day) ||
    year < 1970 ||
    year > 9999 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return null
  }

  const utcMs = Date.UTC(year, month - 1, day)
  if (!Number.isFinite(utcMs)) return null

  const check = new Date(utcMs)
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null
  }

  return Math.round(utcMs / MS_PER_DAY)
}

/**
 * Converts a local Date object into an integer epoch day using its local calendar Y/M/D.
 * Completely immune to Daylight Saving Time (23h / 25h days) and timezone offsets.
 */
export function localDateToEpochDay(date: Date): number {
  const utcMs = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())
  return Math.round(utcMs / MS_PER_DAY)
}

export function epochDayToDateString(epochDay: number): string {
  const utcMs = epochDay * MS_PER_DAY
  const d = new Date(utcMs)
  const y = String(d.getUTCFullYear()).padStart(4, "0")
  const m = String(d.getUTCMonth() + 1).padStart(2, "0")
  const day = String(d.getUTCDate()).padStart(2, "0")
  return `${y}-${m}-${day}`
}

export function epochDayToLocalDate(epochDay: number): Date {
  const utcMs = epochDay * MS_PER_DAY
  const d = new Date(utcMs)
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 12, 0, 0, 0)
}

export function formatLocalDateKey(date: Date): string {
  return epochDayToDateString(localDateToEpochDay(date))
}

export function formatHumanDate(epochDay: number, includeYear = true): string {
  const d = new Date(epochDay * MS_PER_DAY)
  const monthName = SHORT_MONTHS[d.getUTCMonth()] ?? "Jan"
  const day = d.getUTCDate()
  const year = d.getUTCFullYear()
  return includeYear ? `${monthName} ${day}, ${year}` : `${monthName} ${day}`
}

export function formatRefreshTime(date: Date): string {
  const hh = String(date.getHours()).padStart(2, "0")
  const mm = String(date.getMinutes()).padStart(2, "0")
  return `${hh}:${mm}`
}

export function semanticTierForDays(daysRemaining: number): SemanticStatusTier {
  if (daysRemaining < 0) return "expired"
  if (daysRemaining === 0) return "today"
  if (daysRemaining <= 3) return "urgent"
  if (daysRemaining <= 7) return "amber"
  if (daysRemaining <= 30) return "healthy"
  return "abundant"
}

/**
 * Computes expiration date, remaining days, progress fraction, and semantic tier
 * strictly from `startDay`, `periodDays`, and `autoRenew` without accumulating drift.
 */
export function calculatePlanStatus(
  plan: Pick<SimPlan, "startDay" | "periodDays" | "autoRenew">,
  referenceDate: Date = new Date()
): PlanComputedStatus {
  const startTrimmed = plan.startDay.trim()
  const period = plan.periodDays

  if (!startTrimmed && (!period || period === 0)) {
    return {
      kind: "not_set",
      shortLabel: "Not Set",
      compactLabel: "Not Set",
      detailLabel: "Schedule not configured",
      expiryDateStr: "",
      expiryDisplay: "",
      cycleStartDateStr: "",
      daysRemaining: null,
      remainingProgress: null,
      tier: "notSet",
    }
  }

  if (!startTrimmed || period === 0) {
    return {
      kind: "not_set",
      shortLabel: "Not Set",
      compactLabel: "Not Set",
      detailLabel: "Schedule not configured",
      expiryDateStr: "",
      expiryDisplay: "",
      cycleStartDateStr: "",
      daysRemaining: null,
      remainingProgress: null,
      tier: "notSet",
    }
  }

  const startEpoch = parseCalendarDayToEpochDay(startTrimmed)
  if (
    startEpoch === null ||
    !Number.isSafeInteger(period) ||
    period < 1 ||
    period > 36_500
  ) {
    return {
      kind: "invalid",
      shortLabel: "Invalid",
      compactLabel: "Invalid",
      detailLabel: "Invalid date or cycle",
      expiryDateStr: "",
      expiryDisplay: "",
      cycleStartDateStr: "",
      daysRemaining: null,
      remainingProgress: null,
      tier: "amber",
    }
  }

  const todayEpoch = localDateToEpochDay(referenceDate)
  const elapsedDays = todayEpoch - startEpoch

  // Future activation date
  if (elapsedDays < 0) {
    const startsIn = -elapsedDays
    const firstExpiryEpoch = startEpoch + period
    if (firstExpiryEpoch > 2_932_896) {
      // Beyond year 9999
      return {
        kind: "invalid",
        shortLabel: "Invalid",
        compactLabel: "Invalid",
        detailLabel: "Date out of range",
        expiryDateStr: "",
        expiryDisplay: "",
        cycleStartDateStr: "",
        daysRemaining: null,
        remainingProgress: null,
        tier: "amber",
      }
    }
    const sameYear =
      new Date(startEpoch * MS_PER_DAY).getUTCFullYear() === referenceDate.getFullYear()
    const startHuman = formatHumanDate(startEpoch, !sameYear)
    return {
      kind: "future",
      shortLabel: `Starts ${formatHumanDate(startEpoch, false)}`,
      compactLabel: `In ${startsIn}d`,
      detailLabel: `Starts ${startHuman} · ${period}d cycle`,
      expiryDateStr: epochDayToDateString(firstExpiryEpoch),
      expiryDisplay: formatHumanDate(firstExpiryEpoch, true),
      cycleStartDateStr: epochDayToDateString(startEpoch),
      daysRemaining: firstExpiryEpoch - todayEpoch,
      remainingProgress: null,
      tier: "notSet",
    }
  }

  // Elapsed >= 0: active, due today, or expired
  const cycleIndex = plan.autoRenew ? Math.floor(elapsedDays / period) : 0
  const cycleStartEpoch = startEpoch + cycleIndex * period
  const expiryEpoch = startEpoch + (cycleIndex + 1) * period

  if (expiryEpoch > 2_932_896) {
    return {
      kind: "invalid",
      shortLabel: "Invalid",
      compactLabel: "Invalid",
      detailLabel: "Date out of range",
      expiryDateStr: "",
      expiryDisplay: "",
      cycleStartDateStr: "",
      daysRemaining: null,
      remainingProgress: null,
      tier: "amber",
    }
  }

  const daysRemaining = expiryEpoch - todayEpoch
  const expiryDateStr = epochDayToDateString(expiryEpoch)
  const sameYear =
    new Date(expiryEpoch * MS_PER_DAY).getUTCFullYear() === referenceDate.getFullYear()
  const expiryHumanShort = formatHumanDate(expiryEpoch, !sameYear)
  const expiryHumanFull = formatHumanDate(expiryEpoch, true)
  const cycleStartStr = epochDayToDateString(cycleStartEpoch)

  if (daysRemaining < 0) {
    const ago = Math.abs(daysRemaining)
    return {
      kind: "expired",
      shortLabel: "Expired",
      compactLabel: "Expired",
      detailLabel: `Expired ${ago === 1 ? "1 day ago" : `${ago} days ago`} (${expiryHumanShort})`,
      expiryDateStr,
      expiryDisplay: expiryHumanFull,
      cycleStartDateStr: cycleStartStr,
      daysRemaining,
      remainingProgress: 0,
      tier: "expired",
    }
  }

  if (daysRemaining === 0) {
    return {
      kind: "today",
      shortLabel: "Today",
      compactLabel: "Today",
      detailLabel: plan.autoRenew ? "Renews today" : "Expires today",
      expiryDateStr,
      expiryDisplay: expiryHumanFull,
      cycleStartDateStr: cycleStartStr,
      daysRemaining: 0,
      remainingProgress: 0.03,
      tier: "today",
    }
  }

  const rawProgress = Math.max(0, Math.min(1, daysRemaining / period))
  const tier = semanticTierForDays(daysRemaining)
  const verb = plan.autoRenew ? "Renews" : "Expires"

  return {
    kind: "active",
    shortLabel: daysRemaining === 1 ? "1 day" : `${daysRemaining} days`,
    compactLabel: `${daysRemaining}d`,
    detailLabel: `${verb} ${expiryHumanShort}`,
    expiryDateStr,
    expiryDisplay: expiryHumanFull,
    cycleStartDateStr: cycleStartStr,
    daysRemaining,
    remainingProgress: rawProgress,
    tier,
  }
}

/**
 * Computes the next local midnight (+5s safety buffer) for WidgetKit timeline reloads.
 */
export function nextLocalMidnight(now: Date = new Date()): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 5, 0)
}

/**
 * Sorts SIM plans by user-defined `sortOrder`, breaking ties stably by original array position.
 */
export function sortPlansByOrder(plans: readonly SimPlan[]): SimPlan[] {
  return plans
    .map((plan, idx) => ({ plan, idx }))
    .sort((a, b) => {
      if (a.plan.sortOrder !== b.plan.sortOrder) {
        return a.plan.sortOrder - b.plan.sortOrder
      }
      return a.idx - b.idx
    })
    .map((entry, normalizedIndex) => ({
      ...entry.plan,
      sortOrder: normalizedIndex,
    }))
}

/**
 * Sorts SIM plans by expiration urgency for the Small (2×2) widget:
 *  1. Expired & Due Today first
 *  2. Active plans by lowest `daysRemaining`
 *  3. Future plans by start proximity
 *  4. Unconfigured ("Not Set") plans last
 *  Ties preserve user `sortOrder`.
 */
export function sortPlansByUrgency(
  plans: readonly SimPlan[],
  referenceDate: Date = new Date()
): Array<{ plan: SimPlan; status: PlanComputedStatus }> {
  const ordered = sortPlansByOrder(plans)
  const decorated = ordered.map((plan, index) => ({
    plan,
    status: calculatePlanStatus(plan, referenceDate),
    index,
  }))

  function urgencyRank(status: PlanComputedStatus): number {
    switch (status.kind) {
      case "expired":
      case "today":
        return 0
      case "active":
        return 1
      case "invalid":
        return 2
      case "future":
        return 3
      case "not_set":
        return 4
    }
  }

  decorated.sort((a, b) => {
    const rankA = urgencyRank(a.status)
    const rankB = urgencyRank(b.status)
    if (rankA !== rankB) return rankA - rankB

    const daysA = a.status.daysRemaining
    const daysB = b.status.daysRemaining
    if (daysA !== null && daysB !== null && daysA !== daysB) {
      return daysA - daysB
    }
    return a.index - b.index
  })

  return decorated.map(({ plan, status }) => ({ plan, status }))
}

/**
 * Parses `Widget.parameter` supporting both simple 1-based page numbers ("1", "2", "page=2")
 * and JSON strings ('{"page":2}') used by `Widget.preview`.
 */
export function parseWidgetPageParameter(rawParam: string, totalPages: number): number {
  const safeTotal = Math.max(1, totalPages)
  const trimmed = (rawParam ?? "").trim()
  if (!trimmed) return 1

  if (trimmed.startsWith("{")) {
    try {
      const parsed: unknown = JSON.parse(trimmed)
      if (parsed && typeof parsed === "object" && "page" in parsed) {
        const val = Number((parsed as { page: unknown }).page)
        if (Number.isFinite(val) && val >= 1) {
          return Math.min(safeTotal, Math.floor(val))
        }
      }
    } catch {
      // Fall through to plain number parsing
    }
  }

  const match = /(\d+)/.exec(trimmed)
  if (match) {
    const pageNum = parseInt(match[1], 10)
    if (Number.isFinite(pageNum) && pageNum >= 1) {
      return Math.min(safeTotal, pageNum)
    }
  }

  return 1
}

export interface PortfolioStats {
  total: number
  active: number
  attention: number
  expired: number
  notSet: number
}

export function computePortfolioStats(
  plans: readonly SimPlan[],
  referenceDate: Date = new Date()
): PortfolioStats {
  let active = 0
  let attention = 0
  let expired = 0
  let notSet = 0

  for (const plan of plans) {
    const st = calculatePlanStatus(plan, referenceDate)
    if (st.kind === "expired") {
      expired += 1
      attention += 1
    } else if (st.kind === "today") {
      active += 1
      attention += 1
    } else if (st.kind === "active") {
      active += 1
      if (st.daysRemaining !== null && st.daysRemaining <= 7) {
        attention += 1
      }
    } else if (st.kind === "future") {
      active += 1
    } else {
      notSet += 1
    }
  }

  return {
    total: plans.length,
    active,
    attention,
    expired,
    notSet,
  }
}

/**
 * Computes the updated `startDay` and `periodDays` when recording a manual renewal.
 * - For non-recurring plans still active in the future, advances `startDay` to the current
 *   `expiryDateStr` so early manual top-ups extend validity by one full period without losing remaining days.
 * - For expired or unconfigured plans (or recurring plans), anchors `startDay` to `today`.
 */
export function applyManualRenewal(
  plan: SimPlan,
  referenceDate: Date = new Date()
): SimPlan {
  const todayStr = formatLocalDateKey(referenceDate)
  const effectivePeriod = plan.periodDays >= 1 ? plan.periodDays : 30
  const status = calculatePlanStatus(plan, referenceDate)

  if (!plan.autoRenew && (status.kind === "active" || status.kind === "today") && status.expiryDateStr) {
    return {
      ...plan,
      startDay: status.expiryDateStr,
      periodDays: effectivePeriod,
    }
  }

  return {
    ...plan,
    startDay: todayStr,
    periodDays: effectivePeriod,
  }
}
