import {
  COUNTRIES,
  findCountryByCode,
  findCountryByPrefix,
  type CountryOption,
  type PlanComputedStatus,
  type SemanticStatusTier,
  type SimPlan,
} from "./models"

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
  const trimmed = rawPrefix.trim().replace(/＋/g, "+").replace(/\s+/g, "")
  if (!trimmed) return ""
  const digits = trimmed.replace(/\D/g, "")
  if (!digits) return ""
  return `+${digits}`
}

/**
 * Parses phone input that may include a pasted international prefix (e.g. "+852 9123 8744").
 * When a leading "+" (or fullwidth "＋") is present, splits out any matching calling prefix
 * and matched country so national digits are never stored with a duplicate prefix.
 */
export function parsePhoneInputWithPrefix(
  rawInput: string,
  currentPrefix: string,
  currentCountryCode?: string
): {
  nationalDigits: string
  detectedPrefix: string | null
  detectedCountry: CountryOption | null
} {
  const normalizedRaw = rawInput.trim().replace(/＋/g, "+")
  const allDigits = cleanPhoneDigits(normalizedRaw)
  if (!normalizedRaw.startsWith("+") || !allDigits) {
    return {
      nationalDigits: allDigits,
      detectedPrefix: null,
      detectedCountry: null,
    }
  }

  const cleanCurrentPrefix = normalizeCallingPrefix(currentPrefix)
  const currentPrefixDigits = cleanCurrentPrefix.replace(/\D/g, "")

  // Prefer matching the currently selected prefix first if total length exceeds local minimum
  if (
    currentPrefixDigits.length > 0 &&
    allDigits.startsWith(currentPrefixDigits) &&
    allDigits.length > currentPrefixDigits.length + 3
  ) {
    const keepCurrentCountry = currentCountryCode
      ? findCountryByCode(currentCountryCode) ?? null
      : null
    const matchedCountry =
      keepCurrentCountry && keepCurrentCountry.prefix === cleanCurrentPrefix
        ? keepCurrentCountry
        : findCountryByPrefix(cleanCurrentPrefix) ?? null
    return {
      nationalDigits: allDigits.slice(currentPrefixDigits.length),
      detectedPrefix: cleanCurrentPrefix,
      detectedCountry: matchedCountry,
    }
  }

  // Otherwise match against known country prefixes (longest prefix digits first)
  const sortedByPrefixLen = [...COUNTRIES].sort(
    (a, b) => b.prefix.length - a.prefix.length
  )
  for (const country of sortedByPrefixLen) {
    const pDigits = country.prefix.replace(/\D/g, "")
    if (
      pDigits.length > 0 &&
      allDigits.startsWith(pDigits) &&
      allDigits.length > pDigits.length + 3
    ) {
      const preferred =
        country.prefix === "+1" && currentCountryCode === "CA"
          ? findCountryByCode("CA") ?? country
          : country.prefix === "+1"
            ? findCountryByCode("US") ?? country
            : country
      return {
        nationalDigits: allDigits.slice(pDigits.length),
        detectedPrefix: preferred.prefix,
        detectedCountry: preferred,
      }
    }
  }

  return {
    nationalDigits: allDigits,
    detectedPrefix: null,
    detectedCountry: null,
  }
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

export type NormalizedWidgetKind = "small" | "medium" | "large" | "accessory"

export function normalizeWidgetFamily(
  family: string | undefined
): NormalizedWidgetKind {
  if (family === "systemSmall") return "small"
  if (
    family === "systemLarge" ||
    family === "systemExtraLarge" ||
    family === "systemExtraLargePortrait"
  ) {
    return "large"
  }
  if (
    family === "accessoryRectangular" ||
    family === "accessoryCircular" ||
    family === "accessoryInline"
  ) {
    return "accessory"
  }
  return "medium"
}

export interface WidgetLayoutMetrics {
  kind: "small" | "medium" | "large"
  width: number
  height: number
  isCompactH: boolean
  outerPadH: number
  outerPadV: number
  headerHeight: number
  footerHeight: number
  sectionGap: number
  cardRadius: number
  cardPadV: number
  innerPadH: number
  cardAvailHeight: number
  perPage: number
  rowHeight: number
}

/**
 * Computes exact, strictly bounded widget dimensions and row capacities from `displaySize`
 * so rows never overflow or clip on any iPhone screen size or Display Zoom mode.
 */
export function computeWidgetLayoutMetrics(
  kind: "small" | "medium" | "large",
  displaySize?: { width: number; height: number } | null
): WidgetLayoutMetrics {
  const hasValidSize =
    Boolean(displaySize) &&
    Number.isFinite(displaySize?.width) &&
    Number.isFinite(displaySize?.height) &&
    (displaySize?.width ?? 0) > 40 &&
    (displaySize?.height ?? 0) > 40

  if (kind === "small") {
    const width = hasValidSize ? displaySize!.width : 158
    const height = hasValidSize ? displaySize!.height : 158
    const isCompactH = height < 156
    const outerPad = isCompactH ? 9.5 : 10.5
    const headerHeight = 18
    const sectionGap = 4.5
    const cardPadV = 1.5
    const cardAvailHeight = Math.max(
      76,
      height - outerPad * 2 - headerHeight - sectionGap
    )
    const perPage = 2
    const rowHeight = Math.max(
      36,
      Math.floor((cardAvailHeight - cardPadV * 2 - 0.5) / perPage)
    )
    return {
      kind: "small",
      width,
      height,
      isCompactH,
      outerPadH: outerPad,
      outerPadV: outerPad,
      headerHeight,
      footerHeight: 0,
      sectionGap,
      cardRadius: isCompactH ? 10 : 11,
      cardPadV,
      innerPadH: isCompactH ? 8 : 9,
      cardAvailHeight,
      perPage,
      rowHeight,
    }
  }

  if (kind === "large") {
    const width = hasValidSize ? displaySize!.width : 338
    const height = hasValidSize ? displaySize!.height : 354
    const isCompactH = height < 348
    const outerPadH = width < 312 ? 11 : 13
    const outerPadV = isCompactH ? 9 : 10.5
    const headerHeight = 20
    const footerHeight = 12
    const sectionGap = isCompactH ? 4.5 : 5.5
    const cardPadV = 2
    const cardAvailHeight = Math.max(
      180,
      height - outerPadV * 2 - headerHeight - footerHeight - sectionGap * 2
    )
    const perPage = Math.max(
      4,
      Math.min(7, Math.floor((cardAvailHeight - cardPadV * 2) / 42))
    )
    const dividersHeight = Math.max(0, perPage - 1) * 0.5
    const rowHeight = Math.max(
      38,
      Math.floor((cardAvailHeight - cardPadV * 2 - dividersHeight) / perPage)
    )
    return {
      kind: "large",
      width,
      height,
      isCompactH,
      outerPadH,
      outerPadV,
      headerHeight,
      footerHeight,
      sectionGap,
      cardRadius: 11.5,
      cardPadV,
      innerPadH: width < 312 ? 9.5 : 11,
      cardAvailHeight,
      perPage,
      rowHeight,
    }
  }

  // Medium (4×2)
  const width = hasValidSize ? displaySize!.width : 338
  const height = hasValidSize ? displaySize!.height : 158
  const isCompactH = height < 156
  const outerPadH = width < 312 ? 10.5 : 12.5
  const outerPadV = isCompactH ? 8 : 9.5
  const headerHeight = isCompactH ? 18 : 20
  const sectionGap = isCompactH ? 4 : 5
  const cardPadV = 1.5
  const cardAvailHeight = Math.max(
    74,
    height - outerPadV * 2 - headerHeight - sectionGap
  )
  const perPage = cardAvailHeight < 95 ? 3 : 4
  const dividersHeight = Math.max(0, perPage - 1) * 0.5
  const rowHeight = Math.max(
    22,
    Math.floor((cardAvailHeight - cardPadV * 2 - dividersHeight) / perPage)
  )
  return {
    kind: "medium",
    width,
    height,
    isCompactH,
    outerPadH,
    outerPadV,
    headerHeight,
    footerHeight: 0,
    sectionGap,
    cardRadius: isCompactH ? 10 : 11,
    cardPadV,
    innerPadH: width < 312 ? 9 : 10.5,
    cardAvailHeight,
    perPage,
    rowHeight,
  }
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

export interface ResolvedWidgetPagination {
  currentPage: number
  prevPage: number
  nextPage: number
  slotKey: string
  isPreview: boolean
}

/**
 * Resolves the active widget page by combining `Widget.parameter` with interactive
 * `AppIntent` page state stored per `(widgetKind, parameterSlot)`.
 */
export function resolveWidgetPagination(
  rawParam: string,
  kind: "small" | "medium" | "large",
  totalPages: number,
  storedPages?: Readonly<Record<string, number>>
): ResolvedWidgetPagination {
  const safeTotal = Math.max(1, totalPages)
  const trimmed = (rawParam ?? "").trim()

  if (trimmed.startsWith("{")) {
    try {
      const parsed: unknown = JSON.parse(trimmed)
      if (parsed && typeof parsed === "object") {
        const rec = parsed as Record<string, unknown>
        if (rec.preview === true && "page" in rec) {
          const previewPage = Math.max(
            1,
            Math.min(safeTotal, Math.floor(Number(rec.page) || 1))
          )
          return {
            currentPage: previewPage,
            prevPage: previewPage > 1 ? previewPage - 1 : safeTotal,
            nextPage: previewPage < safeTotal ? previewPage + 1 : 1,
            slotKey: `${kind}::preview`,
            isPreview: true,
          }
        }
      }
    } catch {
      // Ignore malformed JSON and fall back to slot key parsing
    }
  }

  const slotSuffix = trimmed || "default"
  const slotKey = `${kind}::${slotSuffix}`
  const paramDefaultPage = parseWidgetPageParameter(trimmed, safeTotal)

  const stored = storedPages?.[slotKey]
  const rawActive =
    typeof stored === "number" && Number.isFinite(stored) && stored >= 1
      ? Math.floor(stored)
      : paramDefaultPage
  const currentPage = Math.max(1, Math.min(safeTotal, rawActive))

  return {
    currentPage,
    prevPage: currentPage > 1 ? currentPage - 1 : safeTotal,
    nextPage: currentPage < safeTotal ? currentPage + 1 : 1,
    slotKey,
    isPreview: false,
  }
}

export function encodeWidgetPageIntentPayload(slotKey: string, page: number): string {
  return JSON.stringify({ slotKey, page: Math.max(1, Math.trunc(page)) })
}

export function decodeWidgetPageIntentPayload(
  raw: string
): { slotKey: string; page: number } | null {
  if (typeof raw !== "string" || !raw.trim()) return null
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== "object") return null
    const rec = parsed as Record<string, unknown>
    if (typeof rec.slotKey !== "string" || !rec.slotKey.trim()) return null
    const page = Number(rec.page)
    if (!Number.isFinite(page) || page < 1) return null
    return {
      slotKey: rec.slotKey.trim(),
      page: Math.max(1, Math.trunc(page)),
    }
  } catch {
    return null
  }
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
 * - For non-recurring plans still active with days remaining, anchors `startDay` to `today`
 *   and extends `periodDays` to `daysRemaining + cycleDays` so early top-ups preserve
 *   remaining validity while keeping the SIM in active status (never flipping to gray "Starts …").
 * - For future-scheduled non-recurring plans, extends `periodDays` by one additional cycle.
 * - For expired, due-today, unconfigured, or recurring plans, anchors `startDay` to `today`.
 */
export function applyManualRenewal(
  plan: SimPlan,
  referenceDate: Date = new Date()
): SimPlan {
  const todayStr = formatLocalDateKey(referenceDate)
  const effectivePeriod = plan.periodDays >= 1 ? plan.periodDays : 30
  const status = calculatePlanStatus(plan, referenceDate)

  if (
    !plan.autoRenew &&
    status.kind === "active" &&
    status.daysRemaining !== null &&
    status.daysRemaining > 0
  ) {
    const extendedDays = Math.min(36_500, status.daysRemaining + effectivePeriod)
    return {
      ...plan,
      startDay: todayStr,
      periodDays: extendedDays,
    }
  }

  if (!plan.autoRenew && status.kind === "future" && plan.startDay.trim()) {
    const extendedDays = Math.min(36_500, effectivePeriod + effectivePeriod)
    return {
      ...plan,
      periodDays: extendedDays,
    }
  }

  return {
    ...plan,
    startDay: todayStr,
    periodDays: effectivePeriod,
  }
}
