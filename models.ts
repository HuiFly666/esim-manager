export interface SimPlan {
  id: string
  name: string
  countryCode: string
  flag: string
  prefix: string
  phone: string
  startDay: string
  periodDays: number
  autoRenew: boolean
  notes: string
  sortOrder: number
  notificationEnabled: boolean
}

export interface LegacyPlanInput {
  id?: unknown
  name?: unknown
  countryCode?: unknown
  flag?: unknown
  prefix?: unknown
  phone?: unknown
  startDay?: unknown
  periodDays?: unknown
  autoRenew?: unknown
  notes?: unknown
  sortOrder?: unknown
  notificationEnabled?: unknown
}

export interface CountryOption {
  code: string
  name: string
  prefix: string
  flag: string
}

export const DEFAULT_REMINDER_INTERVALS: readonly number[] = [30, 7, 3, 1, 0]

export interface AppSettings {
  notificationsEnabled: boolean
  reminderIntervalsDays: number[]
  reminderHour: number
  reminderMinute: number
  showProgressBars: boolean
}

export interface BackupEnvelope {
  app: "esim.manager"
  version: 3
  exportedAt: string
  plans: SimPlan[]
  settings?: AppSettings
}

export type SemanticStatusTier =
  | "abundant"
  | "healthy"
  | "amber"
  | "urgent"
  | "today"
  | "expired"
  | "notSet"

export type PlanStatusKind =
  | "active"
  | "today"
  | "expired"
  | "future"
  | "not_set"
  | "invalid"

export interface PlanComputedStatus {
  kind: PlanStatusKind
  shortLabel: string
  compactLabel: string
  detailLabel: string
  expiryDateStr: string
  expiryDisplay: string
  cycleStartDateStr: string
  daysRemaining: number | null
  remainingProgress: number | null
  tier: SemanticStatusTier
}

export function flagFromCountryCode(countryCode: string): string {
  const normalized = countryCode.trim().toUpperCase()
  if (!/^[A-Z]{2}$/.test(normalized)) {
    return "🌐"
  }
  const first = 0x1f1e6 + (normalized.charCodeAt(0) - 65)
  const second = 0x1f1e6 + (normalized.charCodeAt(1) - 65)
  return String.fromCodePoint(first, second)
}

export function countryCodeFromFlag(flag: string): string {
  const chars = Array.from(flag.trim())
  if (chars.length !== 2) return ""
  const cp0 = chars[0].codePointAt(0) ?? 0
  const cp1 = chars[1].codePointAt(0) ?? 0
  if (cp0 < 0x1f1e6 || cp0 > 0x1f1ff || cp1 < 0x1f1e6 || cp1 > 0x1f1ff) {
    return ""
  }
  return String.fromCharCode(cp0 - 0x1f1e6 + 65, cp1 - 0x1f1e6 + 65)
}

const RAW_COUNTRIES: ReadonlyArray<{ code: string; name: string; prefix: string }> = [
  { code: "HK", name: "Hong Kong", prefix: "+852" },
  { code: "US", name: "United States", prefix: "+1" },
  { code: "PH", name: "Philippines", prefix: "+63" },
  { code: "MO", name: "Macao", prefix: "+853" },
  { code: "TW", name: "Taiwan", prefix: "+886" },
  { code: "CN", name: "China Mainland", prefix: "+86" },
  { code: "JP", name: "Japan", prefix: "+81" },
  { code: "KR", name: "South Korea", prefix: "+82" },
  { code: "SG", name: "Singapore", prefix: "+65" },
  { code: "TH", name: "Thailand", prefix: "+66" },
  { code: "MY", name: "Malaysia", prefix: "+60" },
  { code: "VN", name: "Vietnam", prefix: "+84" },
  { code: "ID", name: "Indonesia", prefix: "+62" },
  { code: "KH", name: "Cambodia", prefix: "+855" },
  { code: "LA", name: "Laos", prefix: "+856" },
  { code: "LK", name: "Sri Lanka", prefix: "+94" },
  { code: "IN", name: "India", prefix: "+91" },
  { code: "AU", name: "Australia", prefix: "+61" },
  { code: "NZ", name: "New Zealand", prefix: "+64" },
  { code: "GB", name: "United Kingdom", prefix: "+44" },
  { code: "CA", name: "Canada", prefix: "+1" },
  { code: "DE", name: "Germany", prefix: "+49" },
  { code: "FR", name: "France", prefix: "+33" },
  { code: "IT", name: "Italy", prefix: "+39" },
  { code: "ES", name: "Spain", prefix: "+34" },
  { code: "NL", name: "Netherlands", prefix: "+31" },
  { code: "CH", name: "Switzerland", prefix: "+41" },
  { code: "AT", name: "Austria", prefix: "+43" },
  { code: "BE", name: "Belgium", prefix: "+32" },
  { code: "SE", name: "Sweden", prefix: "+46" },
  { code: "NO", name: "Norway", prefix: "+47" },
  { code: "DK", name: "Denmark", prefix: "+45" },
  { code: "FI", name: "Finland", prefix: "+358" },
  { code: "IE", name: "Ireland", prefix: "+353" },
  { code: "PT", name: "Portugal", prefix: "+351" },
  { code: "PL", name: "Poland", prefix: "+48" },
  { code: "CZ", name: "Czechia", prefix: "+420" },
  { code: "GR", name: "Greece", prefix: "+30" },
  { code: "TR", name: "Turkey", prefix: "+90" },
  { code: "AE", name: "United Arab Emirates", prefix: "+971" },
  { code: "QA", name: "Qatar", prefix: "+974" },
  { code: "SA", name: "Saudi Arabia", prefix: "+966" },
  { code: "IL", name: "Israel", prefix: "+972" },
  { code: "EG", name: "Egypt", prefix: "+20" },
  { code: "ZA", name: "South Africa", prefix: "+27" },
  { code: "MX", name: "Mexico", prefix: "+52" },
  { code: "BR", name: "Brazil", prefix: "+55" },
  { code: "AR", name: "Argentina", prefix: "+54" },
  { code: "CL", name: "Chile", prefix: "+56" },
]

export const COUNTRIES: readonly CountryOption[] = RAW_COUNTRIES.map((item) => ({
  ...item,
  flag: flagFromCountryCode(item.code),
}))

export function findCountryByCode(code: string): CountryOption | undefined {
  const upper = code.trim().toUpperCase()
  if (!upper) return undefined
  return COUNTRIES.find((c) => c.code === upper)
}

export function findCountryByPrefix(prefix: string): CountryOption | undefined {
  const clean = prefix.trim()
  if (!clean) return undefined
  if (clean === "+1") {
    return findCountryByCode("US")
  }
  return COUNTRIES.find((c) => c.prefix === clean)
}

export function inferCountryAndFlag(input: {
  countryCode?: string
  flag?: string
  prefix?: string
  name?: string
}): { countryCode: string; flag: string; prefix: string } {
  const nameLower = (input.name ?? "").trim().toLowerCase()
  let prefix = (input.prefix ?? "").trim()
  if (!prefix) {
    if (nameLower === "club sim") prefix = "+852"
    else if (nameLower === "dito") prefix = "+63"
    else if (nameLower === "saily" || nameLower === "talkatone") prefix = "+1"
  }
  if (prefix && !prefix.startsWith("+") && /^\d+$/.test(prefix)) {
    prefix = "+" + prefix
  }

  let code = (input.countryCode ?? "").trim().toUpperCase()
  if (!/^[A-Z]{2}$/.test(code)) {
    code = ""
  }

  if (!code && input.flag) {
    const fromEmoji = countryCodeFromFlag(input.flag)
    if (fromEmoji) {
      code = fromEmoji
    }
  }

  if (!code && prefix) {
    const matched = findCountryByPrefix(prefix)
    if (matched) {
      code = matched.code
    }
  }

  if (!code) {
    if (nameLower === "club sim") code = "HK"
    else if (nameLower === "dito") code = "PH"
    else if (nameLower === "saily" || nameLower === "talkatone") code = "US"
  }

  const matchedByCode = code ? findCountryByCode(code) : undefined
  if (!prefix && matchedByCode) {
    prefix = matchedByCode.prefix
  }

  const flag = code
    ? flagFromCountryCode(code)
    : input.flag && countryCodeFromFlag(input.flag)
      ? input.flag.trim()
      : "🌐"

  return { countryCode: code, flag, prefix }
}

export function generatePlanId(seedIndex?: number): string {
  const timePart = Date.now().toString(36)
  const randPart = Math.random().toString(36).slice(2, 8)
  const suffix = seedIndex !== undefined ? `_${seedIndex}` : ""
  return `sim_${timePart}_${randPart}${suffix}`
}

export function createEmptyPlan(sortOrder = 0, referenceDate: Date = new Date()): SimPlan {
  const hk = findCountryByCode("HK")
  const y = String(referenceDate.getFullYear()).padStart(4, "0")
  const m = String(referenceDate.getMonth() + 1).padStart(2, "0")
  const d = String(referenceDate.getDate()).padStart(2, "0")
  return {
    id: generatePlanId(sortOrder),
    name: "",
    countryCode: "HK",
    flag: hk ? hk.flag : flagFromCountryCode("HK"),
    prefix: "+852",
    phone: "",
    startDay: `${y}-${m}-${d}`,
    periodDays: 30,
    autoRenew: true,
    notes: "",
    sortOrder,
    notificationEnabled: true,
  }
}

export function createDefaultSettings(): AppSettings {
  return {
    notificationsEnabled: true,
    reminderIntervalsDays: [...DEFAULT_REMINDER_INTERVALS],
    reminderHour: 9,
    reminderMinute: 0,
    showProgressBars: true,
  }
}

export function createDefaultPlans(): SimPlan[] {
  const defaults: ReadonlyArray<{
    id: string
    name: string
    countryCode: string
    prefix: string
  }> = [
    { id: "default_club_sim", name: "Club SIM", countryCode: "HK", prefix: "+852" },
    { id: "default_saily", name: "Saily", countryCode: "US", prefix: "+1" },
    { id: "default_dito", name: "DITO", countryCode: "PH", prefix: "+63" },
    { id: "default_talkatone", name: "Talkatone", countryCode: "US", prefix: "+1" },
  ]

  return defaults.map((item, idx) => ({
    id: item.id,
    name: item.name,
    countryCode: item.countryCode,
    flag: flagFromCountryCode(item.countryCode),
    prefix: item.prefix,
    phone: "",
    startDay: "",
    periodDays: 0,
    autoRenew: true,
    notes: "",
    sortOrder: idx,
    notificationEnabled: true,
  }))
}

export const PERIOD_PRESETS: readonly { label: string; days: number }[] = [
  { label: "7 Days", days: 7 },
  { label: "15 Days", days: 15 },
  { label: "30 Days", days: 30 },
  { label: "90 Days", days: 90 },
  { label: "180 Days", days: 180 },
  { label: "365 Days", days: 365 },
]
