import {
  type AppSettings,
  type BackupEnvelope,
  DEFAULT_REMINDER_INTERVALS,
  type LegacyPlanInput,
  type SimPlan,
  createDefaultPlans,
  createDefaultSettings,
  generatePlanId,
  inferCountryAndFlag,
} from "./models"
import {
  cleanPhoneDigits,
  normalizeCallingPrefix,
  parseCalendarDayToEpochDay,
  sortPlansByOrder,
} from "./utils"

export const PRIMARY_STORAGE_KEY = "esim.manager"
export const LEGACY_V2_STORAGE_KEY = "esim.manager.plans.v2"
export const SETTINGS_STORAGE_KEY = "esim.manager.settings.v1"
export const WIDGET_PAGES_STORAGE_KEY = "esim.manager.widget.pages.v1"

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function sanitizeNationalDigits(rawPhone: string, prefix: string): string {
  const digits = cleanPhoneDigits(rawPhone)
  if (!digits) return ""

  // If rawPhone literally began with "+" + prefix digits (e.g. "+85291238744"), strip the prefix once
  const trimmed = rawPhone.trim()
  const prefixDigits = prefix.replace(/\D/g, "")
  if (
    trimmed.startsWith("+") &&
    prefixDigits.length > 0 &&
    digits.startsWith(prefixDigits) &&
    digits.length > prefixDigits.length + 4
  ) {
    return digits.slice(prefixDigits.length)
  }

  return digits
}

/**
 * Normalizes any v1, v2, or v3 record into a strict `SimPlan` without losing user data
 * and without storing any pre-calculated expiration dates or account balances.
 */
export function normalizePlanRecord(
  raw: LegacyPlanInput,
  fallbackIndex: number,
  usedIds?: Set<string>
): SimPlan {
  const rawName = typeof raw.name === "string" ? raw.name.trim() : ""
  const name = rawName || `SIM ${fallbackIndex + 1}`

  const rawPrefix = typeof raw.prefix === "string" ? normalizeCallingPrefix(raw.prefix) : ""
  const rawFlag = typeof raw.flag === "string" ? raw.flag.trim() : ""
  const rawCountry = typeof raw.countryCode === "string" ? raw.countryCode.trim().toUpperCase() : ""

  const resolvedGeo = inferCountryAndFlag({
    countryCode: rawCountry,
    flag: rawFlag,
    prefix: rawPrefix,
    name,
  })

  const rawPhoneStr =
    typeof raw.phone === "string"
      ? raw.phone
      : typeof raw.phone === "number" && Number.isFinite(raw.phone)
        ? String(Math.trunc(raw.phone))
        : ""
  const phone = sanitizeNationalDigits(rawPhoneStr, resolvedGeo.prefix)

  const startDay = typeof raw.startDay === "string" ? raw.startDay.trim() : ""

  let periodDays = 0
  if (typeof raw.periodDays === "number" && Number.isFinite(raw.periodDays)) {
    periodDays = Math.max(0, Math.trunc(raw.periodDays))
  } else if (typeof raw.periodDays === "string" && /^\d+$/.test(raw.periodDays.trim())) {
    periodDays = Math.max(0, parseInt(raw.periodDays.trim(), 10))
  }

  const autoRenew = typeof raw.autoRenew === "boolean" ? raw.autoRenew : true
  const notes = typeof raw.notes === "string" ? raw.notes : ""
  const sortOrder =
    typeof raw.sortOrder === "number" && Number.isFinite(raw.sortOrder)
      ? Math.trunc(raw.sortOrder)
      : fallbackIndex
  const notificationEnabled =
    typeof raw.notificationEnabled === "boolean" ? raw.notificationEnabled : true

  let id = typeof raw.id === "string" && raw.id.trim() ? raw.id.trim() : ""
  if (!id) {
    // Deterministic fallback ID for legacy records so widget reloads keep stable keys before first edit
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || "plan"
    id = `legacy_${fallbackIndex}_${slug}`
  }
  if (usedIds) {
    if (usedIds.has(id)) {
      id = generatePlanId(fallbackIndex)
    }
    usedIds.add(id)
  }

  return {
    id,
    name,
    countryCode: resolvedGeo.countryCode,
    flag: resolvedGeo.flag,
    prefix: resolvedGeo.prefix,
    phone,
    startDay,
    periodDays,
    autoRenew,
    notes,
    sortOrder,
    notificationEnabled,
  }
}

export function normalizePlanArray(items: readonly unknown[]): SimPlan[] {
  const usedIds = new Set<string>()
  const normalized: SimPlan[] = []
  items.forEach((item, index) => {
    if (isRecord(item)) {
      normalized.push(normalizePlanRecord(item as LegacyPlanInput, index, usedIds))
    }
  })
  return sortPlansByOrder(normalized)
}

/**
 * Loads user SIM plans with non-destructive migration from `"esim.manager"` and `"esim.manager.plans.v2"`.
 * Never overwrites existing user records (including an intentionally empty list `[]`) with sample data.
 */
export function loadPlans(options?: { persistMigration?: boolean }): SimPlan[] {
  const hasPrimary = Storage.contains(PRIMARY_STORAGE_KEY)
  const primaryRaw = Storage.get<unknown>(PRIMARY_STORAGE_KEY)

  if (hasPrimary && Array.isArray(primaryRaw)) {
    const normalized = normalizePlanArray(primaryRaw)
    if (options?.persistMigration) {
      const needsUpgrade = primaryRaw.some(
        (item) =>
          !isRecord(item) ||
          typeof item.id !== "string" ||
          typeof item.countryCode !== "string" ||
          typeof item.sortOrder !== "number" ||
          typeof item.notificationEnabled !== "boolean" ||
          typeof item.notes !== "string" ||
          "expiry" in item ||
          "expiryDate" in item ||
          "balance" in item
      )
      if (needsUpgrade) {
        Storage.set(PRIMARY_STORAGE_KEY, normalized)
      }
    }
    return normalized
  }

  // Check if primary stored an envelope object `{ plans: [...] }`
  if (hasPrimary && isRecord(primaryRaw) && Array.isArray(primaryRaw.plans)) {
    const normalized = normalizePlanArray(primaryRaw.plans)
    if (options?.persistMigration) {
      Storage.set(PRIMARY_STORAGE_KEY, normalized)
    }
    return normalized
  }

  const hasLegacyV2 = Storage.contains(LEGACY_V2_STORAGE_KEY)
  const legacyV2Raw = Storage.get<unknown>(LEGACY_V2_STORAGE_KEY)

  if (hasLegacyV2 && Array.isArray(legacyV2Raw)) {
    const migrated = normalizePlanArray(legacyV2Raw)
    if (options?.persistMigration) {
      Storage.set(PRIMARY_STORAGE_KEY, migrated)
    }
    return migrated
  }

  if (hasLegacyV2 && isRecord(legacyV2Raw) && Array.isArray(legacyV2Raw.plans)) {
    const migrated = normalizePlanArray(legacyV2Raw.plans)
    if (options?.persistMigration) {
      Storage.set(PRIMARY_STORAGE_KEY, migrated)
    }
    return migrated
  }

  // First-time launch with no stored data under either key
  return createDefaultPlans()
}

export function savePlans(plans: readonly SimPlan[]): boolean {
  const ordered = sortPlansByOrder(plans).map((plan, idx) => ({
    id: plan.id,
    name: plan.name.trim(),
    countryCode: plan.countryCode.trim().toUpperCase(),
    flag: plan.flag,
    prefix: normalizeCallingPrefix(plan.prefix),
    phone: cleanPhoneDigits(plan.phone),
    startDay: plan.startDay.trim(),
    periodDays: Math.max(0, Math.trunc(plan.periodDays)),
    autoRenew: Boolean(plan.autoRenew),
    notes: plan.notes,
    sortOrder: idx,
    notificationEnabled: Boolean(plan.notificationEnabled),
  }))

  return Storage.set(PRIMARY_STORAGE_KEY, ordered)
}

export function normalizeSettings(raw: unknown): AppSettings {
  const defaults = createDefaultSettings()
  if (!isRecord(raw)) return defaults

  const notificationsEnabled =
    typeof raw.notificationsEnabled === "boolean"
      ? raw.notificationsEnabled
      : defaults.notificationsEnabled

  let reminderIntervalsDays = [...DEFAULT_REMINDER_INTERVALS]
  if (Array.isArray(raw.reminderIntervalsDays)) {
    const cleaned = Array.from(
      new Set(
        raw.reminderIntervalsDays
          .filter((v): v is number => typeof v === "number" && Number.isFinite(v))
          .map((v) => Math.trunc(v))
          .filter((v) => v >= 0 && v <= 365)
      )
    ).sort((a, b) => b - a)
    reminderIntervalsDays = cleaned
  }

  const reminderHour =
    typeof raw.reminderHour === "number" &&
    Number.isFinite(raw.reminderHour) &&
    raw.reminderHour >= 0 &&
    raw.reminderHour <= 23
      ? Math.trunc(raw.reminderHour)
      : defaults.reminderHour

  const reminderMinute =
    typeof raw.reminderMinute === "number" &&
    Number.isFinite(raw.reminderMinute) &&
    raw.reminderMinute >= 0 &&
    raw.reminderMinute <= 59
      ? Math.trunc(raw.reminderMinute)
      : defaults.reminderMinute

  const showProgressBars =
    typeof raw.showProgressBars === "boolean" ? raw.showProgressBars : defaults.showProgressBars

  return {
    notificationsEnabled,
    reminderIntervalsDays,
    reminderHour,
    reminderMinute,
    showProgressBars,
  }
}

export function loadSettings(): AppSettings {
  const raw = Storage.get<unknown>(SETTINGS_STORAGE_KEY)
  return normalizeSettings(raw)
}

export function saveSettings(settings: AppSettings): boolean {
  return Storage.set(SETTINGS_STORAGE_KEY, normalizeSettings(settings))
}

export function loadWidgetPageMap(): Record<string, number> {
  const raw = Storage.get<unknown>(WIDGET_PAGES_STORAGE_KEY)
  if (!isRecord(raw)) return {}
  const clean: Record<string, number> = {}
  for (const [key, val] of Object.entries(raw)) {
    if (typeof val === "number" && Number.isFinite(val) && val >= 1) {
      clean[key] = Math.max(1, Math.trunc(val))
    }
  }
  return clean
}

export function saveWidgetPageForSlot(slotKey: string, page: number): boolean {
  const trimmedKey = slotKey.trim()
  if (!trimmedKey || !Number.isFinite(page) || page < 1) return false
  const current = loadWidgetPageMap()
  current[trimmedKey] = Math.max(1, Math.trunc(page))
  return Storage.set(WIDGET_PAGES_STORAGE_KEY, current)
}

export function serializeBackupJson(plans: readonly SimPlan[], settings: AppSettings): string {
  const envelope: BackupEnvelope = {
    app: "esim.manager",
    version: 3,
    exportedAt: new Date().toISOString(),
    plans: sortPlansByOrder(plans),
    settings: normalizeSettings(settings),
  }
  return JSON.stringify(envelope, null, 2)
}

export interface ValidatedImportPayload {
  plans: SimPlan[]
  settings?: AppSettings
  warnings: string[]
}

/**
 * Parses and strictly validates an imported JSON backup (supporting v3 BackupEnvelope
 * as well as legacy v1/v2 `Plan[]` arrays). Rejects malformed records or invalid dates.
 */
export function parseAndValidateImportJson(jsonText: string): ValidatedImportPayload {
  const trimmed = jsonText.trim()
  if (!trimmed) {
    throw new Error("The JSON content is empty.")
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(trimmed)
  } catch {
    throw new Error("Invalid JSON syntax. Please select a valid eSIM Manager JSON backup.")
  }

  let rawPlans: unknown[]
  let rawSettings: unknown = undefined

  if (Array.isArray(parsed)) {
    rawPlans = parsed
  } else if (isRecord(parsed) && Array.isArray(parsed.plans)) {
    rawPlans = parsed.plans
    rawSettings = parsed.settings
  } else {
    throw new Error("JSON must contain a 'plans' array or a top-level array of SIM records.")
  }

  if (rawPlans.length > 500) {
    throw new Error("Import exceeds the maximum supported limit of 500 SIM records.")
  }

  const warnings: string[] = []
  const validatedRaw: LegacyPlanInput[] = []

  rawPlans.forEach((entry, idx) => {
    if (!isRecord(entry)) {
      throw new Error(`Record #${idx + 1} is not a valid JSON object.`)
    }
    const nameVal = typeof entry.name === "string" ? entry.name.trim() : ""
    if (!nameVal) {
      throw new Error(`Record #${idx + 1} is missing a valid 'name'.`)
    }

    const prefixVal = typeof entry.prefix === "string" ? normalizeCallingPrefix(entry.prefix) : ""
    if (entry.prefix !== undefined && entry.prefix !== "" && !/^\+[1-9]\d{0,3}$/.test(prefixVal)) {
      throw new Error(`Record "${nameVal}" has an invalid calling prefix "${String(entry.prefix)}".`)
    }

    const rawPhoneStr =
      typeof entry.phone === "string"
        ? entry.phone
        : typeof entry.phone === "number" && Number.isFinite(entry.phone)
          ? String(Math.trunc(entry.phone))
          : ""
    const sanitizedPhone = sanitizeNationalDigits(rawPhoneStr, prefixVal)
    if (sanitizedPhone.length > 15) {
      throw new Error(`Record "${nameVal}" exceeds the 15-digit international phone number limit.`)
    }

    const startVal = typeof entry.startDay === "string" ? entry.startDay.trim() : ""
    const periodVal =
      typeof entry.periodDays === "number" && Number.isFinite(entry.periodDays)
        ? Math.trunc(entry.periodDays)
        : typeof entry.periodDays === "string" && /^\d+$/.test(entry.periodDays.trim())
          ? parseInt(entry.periodDays.trim(), 10)
          : 0

    if (startVal && parseCalendarDayToEpochDay(startVal) === null) {
      throw new Error(`Record "${nameVal}" has an invalid startDay "${startVal}" (expected YYYY-MM-DD).`)
    }

    if (periodVal < 0 || periodVal > 36_500) {
      throw new Error(`Record "${nameVal}" has an out-of-range periodDays (${periodVal}).`)
    }

    if ((startVal && periodVal === 0) || (!startVal && periodVal > 0)) {
      warnings.push(`"${nameVal}" had an incomplete schedule and was imported as Not Set.`)
    }

    validatedRaw.push({
      ...entry,
      startDay: startVal && periodVal > 0 ? startVal : "",
      periodDays: startVal && periodVal > 0 ? periodVal : 0,
    })
  })

  const plans = normalizePlanArray(validatedRaw)
  const settings = rawSettings !== undefined ? normalizeSettings(rawSettings) : undefined

  return { plans, settings, warnings }
}

/**
 * Merges imported SIM plans into existing plans without losing user data:
 *  - Matches by `id`, or by `(name + prefix + phone)` when phone is non-empty.
 *  - Appends newly discovered records at the end of `sortOrder`.
 */
export function mergeImportedPlans(
  existing: readonly SimPlan[],
  incoming: readonly SimPlan[]
): { merged: SimPlan[]; added: number; updated: number } {
  const result = existing.map((p) => ({ ...p }))
  let added = 0
  let updated = 0

  for (const item of incoming) {
    const byIdIndex = result.findIndex((p) => p.id === item.id)
    const byIdentityIndex =
      byIdIndex < 0 && item.phone
        ? result.findIndex(
            (p) =>
              p.name.toLowerCase() === item.name.toLowerCase() &&
              p.prefix === item.prefix &&
              p.phone === item.phone
          )
        : -1

    const targetIndex = byIdIndex >= 0 ? byIdIndex : byIdentityIndex
    if (targetIndex >= 0) {
      const prev = result[targetIndex]
      result[targetIndex] = {
        ...item,
        id: prev.id,
        sortOrder: prev.sortOrder,
      }
      updated += 1
    } else {
      const usedIds = new Set(result.map((p) => p.id))
      const safeId = usedIds.has(item.id) ? generatePlanId(result.length) : item.id
      result.push({
        ...item,
        id: safeId,
        sortOrder: result.length,
      })
      added += 1
    }
  }

  return {
    merged: sortPlansByOrder(result),
    added,
    updated,
  }
}
