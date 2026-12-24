import {
  Button,
  DatePicker,
  HStack,
  Image,
  List,
  NavigationStack,
  Picker,
  Section,
  Spacer,
  Stepper,
  Text,
  TextField,
  Toggle,
  VStack,
  useState,
} from "scripting"
import {
  COUNTRIES,
  PERIOD_PRESETS,
  type SimPlan,
  findCountryByCode,
  flagFromCountryCode,
  inferCountryAndFlag,
} from "../models"
import { statusBadgeBgForTier, statusColorForTier } from "../theme"
import {
  applyManualRenewal,
  calculatePlanStatus,
  cleanPhoneDigits,
  epochDayToLocalDate,
  formatFullInternationalNumber,
  formatLocalDateKey,
  formatMaskedPhoneNumber,
  normalizeCallingPrefix,
  parseCalendarDayToEpochDay,
} from "../utils"

export interface SimEditorSheetProps {
  initialPlan: SimPlan
  isNew: boolean
  onSave: (plan: SimPlan) => void
  onCancel: () => void
  onDelete?: (plan: SimPlan) => void
}

const CUSTOM_COUNTRY_TAG = "__CUSTOM__"

export function SimEditorSheet({
  initialPlan,
  isNew,
  onSave,
  onCancel,
  onDelete,
}: SimEditorSheetProps) {
  const initialHasSchedule =
    Boolean(initialPlan.startDay.trim()) && initialPlan.periodDays >= 1
  const initialStartEpoch = parseCalendarDayToEpochDay(initialPlan.startDay)
  const initialStartDateMs =
    initialStartEpoch !== null
      ? epochDayToLocalDate(initialStartEpoch).getTime()
      : new Date().getTime()

  const initialMatchedCountry = findCountryByCode(initialPlan.countryCode)

  const [name, setName] = useState(initialPlan.name)
  const [selectedCountryTag, setSelectedCountryTag] = useState<string>(
    initialMatchedCountry ? initialMatchedCountry.code : CUSTOM_COUNTRY_TAG
  )
  const [customCountryCode, setCustomCountryCode] = useState(
    initialMatchedCountry ? "" : initialPlan.countryCode
  )
  const [prefix, setPrefix] = useState(initialPlan.prefix || "+852")
  const [phone, setPhone] = useState(initialPlan.phone)
  const [hasSchedule, setHasSchedule] = useState(initialHasSchedule)
  const [startDateMs, setStartDateMs] = useState<number>(initialStartDateMs)
  const [periodText, setPeriodText] = useState<string>(
    initialPlan.periodDays >= 1 ? String(initialPlan.periodDays) : "30"
  )
  const [autoRenew, setAutoRenew] = useState<boolean>(initialPlan.autoRenew)
  const [notificationEnabled, setNotificationEnabled] = useState<boolean>(
    initialPlan.notificationEnabled
  )
  const [notes, setNotes] = useState<string>(initialPlan.notes)
  const [validationError, setValidationError] = useState<string>("")
  const [copiedFeedback, setCopiedFeedback] = useState<boolean>(false)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState<boolean>(false)

  const effectiveCountryCode =
    selectedCountryTag === CUSTOM_COUNTRY_TAG
      ? customCountryCode.trim().toUpperCase()
      : selectedCountryTag

  const effectiveFlag = effectiveCountryCode
    ? flagFromCountryCode(effectiveCountryCode)
    : inferCountryAndFlag({ prefix, name }).flag

  const cleanPrefix = normalizeCallingPrefix(prefix)
  const cleanDigits = cleanPhoneDigits(phone)
  const parsedPeriod = /^\d+$/.test(periodText.trim())
    ? parseInt(periodText.trim(), 10)
    : 0
  const effectiveStartDay = hasSchedule ? formatLocalDateKey(new Date(startDateMs)) : ""
  const effectivePeriodDays = hasSchedule ? parsedPeriod : 0

  const previewPlan: SimPlan = {
    ...initialPlan,
    name: name.trim() || "Carrier",
    countryCode: effectiveCountryCode,
    flag: effectiveFlag,
    prefix: cleanPrefix,
    phone: cleanDigits,
    startDay: effectiveStartDay,
    periodDays: effectivePeriodDays,
    autoRenew,
    notes,
    notificationEnabled,
  }

  const liveStatus = calculatePlanStatus(previewPlan, new Date())
  const fullInternational = formatFullInternationalNumber(previewPlan)
  const maskedPreview = formatMaskedPhoneNumber(previewPlan, "verbose")

  function handleCountrySelection(tag: string) {
    setSelectedCountryTag(tag)
    setValidationError("")
    if (tag !== CUSTOM_COUNTRY_TAG) {
      const country = findCountryByCode(tag)
      if (country) {
        setPrefix(country.prefix)
      }
    }
  }

  function handleCopyFullPhone() {
    if (!fullInternational) return
    void Pasteboard.setString(fullInternational)
    HapticFeedback.notificationSuccess()
    setCopiedFeedback(true)
  }

  function handleQuickRenewPreview() {
    const renewed = applyManualRenewal(previewPlan, new Date())
    const epoch = parseCalendarDayToEpochDay(renewed.startDay)
    setHasSchedule(true)
    if (epoch !== null) {
      setStartDateMs(epochDayToLocalDate(epoch).getTime())
    }
    setPeriodText(String(renewed.periodDays))
    HapticFeedback.selection()
    setValidationError("")
  }

  function handleResetStartToToday() {
    setHasSchedule(true)
    setStartDateMs(new Date().getTime())
    if (parsedPeriod < 1) {
      setPeriodText("30")
    }
    HapticFeedback.selection()
    setValidationError("")
  }

  function adjustPeriodDays(delta: number) {
    const base = parsedPeriod >= 1 ? parsedPeriod : 30
    const next = Math.max(1, Math.min(3650, base + delta))
    setPeriodText(String(next))
    setValidationError("")
  }

  function handleCommitSave() {
    const trimmedName = name.trim()
    if (!trimmedName) {
      setValidationError("Please enter a carrier or SIM name.")
      HapticFeedback.rigidImpact()
      return
    }

    if (!cleanPrefix || !/^\+[1-9]\d{0,3}$/.test(cleanPrefix)) {
      setValidationError("Enter a valid international calling prefix such as +852 or +1.")
      HapticFeedback.rigidImpact()
      return
    }

    if (cleanDigits.length > 0) {
      const totalDigits = cleanPrefix.replace(/\D/g, "").length + cleanDigits.length
      if (cleanDigits.length < 4 || totalDigits > 15) {
        setValidationError(
          "Enter the national number without the prefix (4 to 15 international digits total)."
        )
        HapticFeedback.rigidImpact()
        return
      }
    }

    if (
      selectedCountryTag === CUSTOM_COUNTRY_TAG &&
      customCountryCode.trim().length > 0 &&
      !/^[A-Za-z]{2}$/.test(customCountryCode.trim())
    ) {
      setValidationError("Custom ISO country code must be 2 letters (for example, HK or US).")
      HapticFeedback.rigidImpact()
      return
    }

    if (hasSchedule) {
      if (!/^\d+$/.test(periodText.trim()) || parsedPeriod < 1 || parsedPeriod > 3650) {
        setValidationError("Validity period must be a whole number between 1 and 3,650 days.")
        HapticFeedback.rigidImpact()
        return
      }
      if (parseCalendarDayToEpochDay(effectiveStartDay) === null) {
        setValidationError("Please select a valid start date.")
        HapticFeedback.rigidImpact()
        return
      }
    }

    const geo = inferCountryAndFlag({
      countryCode: effectiveCountryCode,
      prefix: cleanPrefix,
      name: trimmedName,
    })

    const saved: SimPlan = {
      ...initialPlan,
      name: trimmedName,
      countryCode: effectiveCountryCode || geo.countryCode,
      flag: effectiveCountryCode ? flagFromCountryCode(effectiveCountryCode) : geo.flag,
      prefix: cleanPrefix,
      phone: cleanDigits,
      startDay: hasSchedule ? effectiveStartDay : "",
      periodDays: hasSchedule ? parsedPeriod : 0,
      autoRenew,
      notes: notes.trim(),
      notificationEnabled,
    }

    HapticFeedback.notificationSuccess()
    onSave(saved)
  }

  return (
    <NavigationStack>
      <List
        listStyle="insetGroup"
        navigationTitle={isNew ? "Add SIM" : "Edit SIM"}
        navigationBarTitleDisplayMode="inline"
        toolbar={{
          cancellationAction: (
            <Button title="Cancel" action={onCancel} />
          ),
          confirmationAction: (
            <Button title="Save" fontWeight="semibold" action={handleCommitSave} />
          ),
        }}
        confirmationDialog={
          !isNew && onDelete
            ? {
                title: `Delete "${initialPlan.name}"?`,
                titleVisibility: "visible",
                isPresented: showDeleteConfirm,
                onChanged: setShowDeleteConfirm,
                message: (
                  <Text>
                    This removes the SIM plan and cancels any scheduled expiration reminders for it.
                  </Text>
                ),
                actions: (
                  <>
                    <Button
                      title="Delete SIM"
                      role="destructive"
                      action={() => {
                        setShowDeleteConfirm(false)
                        onDelete(initialPlan)
                      }}
                    />
                    <Button
                      title="Cancel"
                      role="cancel"
                      action={() => setShowDeleteConfirm(false)}
                    />
                  </>
                ),
              }
            : undefined
        }
      >
        {validationError ? (
          <Section>
            <HStack spacing={8} alignment="center">
              <Image
                systemName="exclamationmark.triangle.fill"
                foregroundStyle="systemRed"
              />
              <Text font="footnote" foregroundStyle="systemRed">
                {validationError}
              </Text>
            </HStack>
          </Section>
        ) : null}

        {/* Carrier & Country Section */}
        <Section
          header={<Text>Carrier & Country</Text>}
          footer={
            <Text>
              Selecting a country automatically updates the flag and calling prefix.
            </Text>
          }
        >
          <TextField
            title="Carrier Name"
            prompt="e.g. Club SIM, Saily, DITO, Talkatone"
            value={name}
            onChanged={(val) => {
              setName(val)
              setValidationError("")
            }}
          />

          <Picker
            title="Country / Region"
            pickerStyle="menu"
            value={selectedCountryTag}
            onChanged={handleCountrySelection}
          >
            {COUNTRIES.map((country) => (
              <Text
                key={country.code}
                tag={country.code}
              >{`${country.flag} ${country.name} (${country.prefix})`}</Text>
            ))}
            <Text tag={CUSTOM_COUNTRY_TAG}>🌐 Other / Custom Prefix</Text>
          </Picker>

          {selectedCountryTag === CUSTOM_COUNTRY_TAG ? (
            <TextField
              title="ISO Country Code"
              prompt="Optional 2-letter code (e.g. SG)"
              textInputAutocapitalization="characters"
              autocorrectionDisabled={true}
              value={customCountryCode}
              onChanged={(val) => setCustomCountryCode(val.slice(0, 2).toUpperCase())}
            />
          ) : null}

          <HStack spacing={8} alignment="center">
            <Text foregroundStyle="secondaryLabel">Resolved Flag</Text>
            <Spacer />
            <Text font={20}>{effectiveFlag}</Text>
            {effectiveCountryCode ? (
              <Text font="footnote" foregroundStyle="secondaryLabel" monospacedDigit>
                {effectiveCountryCode}
              </Text>
            ) : null}
          </HStack>
        </Section>

        {/* Phone Number Section (Full unmasked view & edit) */}
        <Section
          header={<Text>Phone Number</Text>}
          footer={
            <Text>
              The complete number is visible here for editing and stored without spaces. Widgets and lists mask middle digits automatically.
            </Text>
          }
        >
          <TextField
            title="Calling Prefix"
            prompt="+852"
            keyboardType="phonePad"
            value={prefix}
            onChanged={(val) => {
              setPrefix(val)
              setCopiedFeedback(false)
              setValidationError("")
            }}
          />

          <TextField
            title="Phone Number (Full)"
            prompt="National digits without prefix"
            keyboardType="phonePad"
            value={phone}
            onChanged={(val) => {
              setPhone(val.replace(/[^\d]/g, ""))
              setCopiedFeedback(false)
              setValidationError("")
            }}
          />

          <HStack spacing={8} alignment="center">
            <Text font="footnote" foregroundStyle="secondaryLabel">
              Widget & List Display
            </Text>
            <Spacer />
            <Text font="footnote" monospacedDigit foregroundStyle="secondaryLabel">
              {maskedPreview}
            </Text>
          </HStack>

          {fullInternational ? (
            <HStack spacing={8} alignment="center">
              <VStack alignment="leading" spacing={2}>
                <Text font="caption" foregroundStyle="secondaryLabel">
                  Full International Number
                </Text>
                <Text font="footnote" fontWeight="medium" monospacedDigit>
                  {fullInternational}
                </Text>
              </VStack>
              <Spacer />
              <Button
                buttonStyle="bordered"
                title={copiedFeedback ? "Copied" : "Copy"}
                systemImage={copiedFeedback ? "checkmark" : "doc.on.doc"}
                action={handleCopyFullPhone}
              />
            </HStack>
          ) : null}
        </Section>

        {/* Validity & Cycle Schedule Section */}
        <Section
          header={<Text>Validity & Cycle Schedule</Text>}
          footer={
            <Text>
              Auto-renew projects upcoming cycle boundaries relative to the original start day without date drift. It never performs carrier transactions.
            </Text>
          }
        >
          <Toggle
            title="Configure Validity Schedule"
            systemImage="calendar"
            value={hasSchedule}
            onChanged={(enabled) => {
              setHasSchedule(enabled)
              if (enabled && parsedPeriod < 1) {
                setPeriodText("30")
              }
              setValidationError("")
            }}
          />

          {hasSchedule ? (
            <>
              <DatePicker
                title="Start Day"
                displayedComponents={["date"]}
                value={startDateMs}
                onChanged={(ms) => {
                  setStartDateMs(ms)
                  setValidationError("")
                }}
              />

              <Picker
                title="Cycle Preset"
                pickerStyle="menu"
                value={
                  PERIOD_PRESETS.some((p) => p.days === parsedPeriod)
                    ? String(parsedPeriod)
                    : "custom"
                }
                onChanged={(val) => {
                  if (val !== "custom") {
                    setPeriodText(val)
                    setValidationError("")
                  }
                }}
              >
                {PERIOD_PRESETS.map((preset) => (
                  <Text key={String(preset.days)} tag={String(preset.days)}>
                    {preset.label}
                  </Text>
                ))}
                <Text tag="custom">Custom Days</Text>
              </Picker>

              <TextField
                title="Period (Days)"
                prompt="30"
                keyboardType="numberPad"
                value={periodText}
                onChanged={(val) => {
                  setPeriodText(val.replace(/[^\d]/g, ""))
                  setValidationError("")
                }}
              />

              <Stepper
                title={`Adjust Period: ${parsedPeriod >= 1 ? parsedPeriod : 0} ${parsedPeriod === 1 ? "day" : "days"}`}
                onIncrement={() => adjustPeriodDays(1)}
                onDecrement={() => adjustPeriodDays(-1)}
              />

              <Toggle
                title="Auto-Renew Cycle"
                systemImage="arrow.triangle.2.circlepath"
                value={autoRenew}
                onChanged={setAutoRenew}
              />

              {/* Live Calculated Preview */}
              <VStack alignment="leading" spacing={4} padding={{ vertical: 4 }}>
                <HStack spacing={8} alignment="center">
                  <Text font="footnote" foregroundStyle="secondaryLabel">
                    Calculated Status
                  </Text>
                  <Spacer />
                  <Text
                    font="footnote"
                    fontWeight="semibold"
                    monospacedDigit
                    foregroundStyle={statusColorForTier(liveStatus.tier)}
                    padding={{ horizontal: 8, vertical: 2.5 }}
                    background={{
                      style: statusBadgeBgForTier(liveStatus.tier),
                      shape: "capsule",
                    }}
                  >
                    {liveStatus.shortLabel}
                  </Text>
                </HStack>
                {liveStatus.expiryDisplay ? (
                  <HStack spacing={8} alignment="center">
                    <Text font="caption" foregroundStyle="tertiaryLabel">
                      {autoRenew ? "Next Projected Boundary" : "Calculated Expiration"}
                    </Text>
                    <Spacer />
                    <Text font="caption" monospacedDigit foregroundStyle="secondaryLabel">
                      {`${liveStatus.expiryDisplay} (${liveStatus.expiryDateStr})`}
                    </Text>
                  </HStack>
                ) : null}
              </VStack>

              <Button
                title="Reset Start Day to Today"
                systemImage="calendar.badge.clock"
                action={handleResetStartToToday}
              />

              {!isNew ? (
                <Button
                  title="Record Manual Renewal (+1 Cycle)"
                  systemImage="arrow.clockwise"
                  action={handleQuickRenewPreview}
                />
              ) : null}
            </>
          ) : null}
        </Section>

        {/* Reminders & Notes Section */}
        <Section header={<Text>Reminders & Notes</Text>}>
          <Toggle
            title="Expiration Reminders"
            systemImage="bell.badge"
            value={notificationEnabled}
            onChanged={setNotificationEnabled}
          />

          <TextField
            title="Notes"
            prompt="Optional plan notes, top-up rules, or ICCID suffix"
            axis="vertical"
            value={notes}
            onChanged={setNotes}
          />
        </Section>

        {!isNew && onDelete ? (
          <Section>
            <Button
              title="Delete SIM"
              systemImage="trash"
              role="destructive"
              action={() => setShowDeleteConfirm(true)}
            />
          </Section>
        ) : null}
      </List>
    </NavigationStack>
  )
}
