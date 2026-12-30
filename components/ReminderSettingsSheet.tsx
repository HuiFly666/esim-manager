import {
  Button,
  DatePicker,
  HStack,
  Image,
  List,
  Section,
  Spacer,
  Stepper,
  Text,
  Toggle,
  useEffect,
  useState,
} from "scripting"
import { DEFAULT_REMINDER_INTERVALS, type AppSettings, createDefaultSettings } from "../models"

export interface ReminderSettingsSheetProps {
  sessionKey: string
  settings: AppSettings
  lastScheduledCount: number | null
  onSave: (next: AppSettings) => void
  onClose: () => void
}

const PRESET_OFFSETS: ReadonlyArray<{ days: number; label: string; subtitle: string }> = [
  { days: 30, label: "30 Days Before", subtitle: "Early notice for annual or roaming SIMs" },
  { days: 7, label: "7 Days Before", subtitle: "One week before expiration" },
  { days: 3, label: "3 Days Before", subtitle: "Three days remaining" },
  { days: 1, label: "1 Day Before", subtitle: "Day before expiration" },
  { days: 0, label: "Expiration Day", subtitle: "Morning of expiration or renewal" },
]

export function ReminderSettingsSheet({
  sessionKey,
  settings,
  lastScheduledCount,
  onSave,
  onClose,
}: ReminderSettingsSheetProps) {
  const [activeSessionKey, setActiveSessionKey] = useState<string>(sessionKey)
  const [notificationsEnabled, setNotificationsEnabled] = useState(
    settings.notificationsEnabled
  )
  const [intervals, setIntervals] = useState<number[]>(() =>
    [...settings.reminderIntervalsDays].sort((a, b) => b - a)
  )
  const [timeMs, setTimeMs] = useState<number>(() =>
    new Date(2026, 0, 1, settings.reminderHour, settings.reminderMinute, 0, 0).getTime()
  )
  const [customOffset, setCustomOffset] = useState<number>(14)
  const [showProgressBars, setShowProgressBars] = useState<boolean>(
    settings.showProgressBars
  )

  function syncFromSettings(src: AppSettings) {
    setNotificationsEnabled(src.notificationsEnabled)
    setIntervals([...src.reminderIntervalsDays].sort((a, b) => b - a))
    setTimeMs(
      new Date(2026, 0, 1, src.reminderHour, src.reminderMinute, 0, 0).getTime()
    )
    setCustomOffset(14)
    setShowProgressBars(src.showProgressBars)
  }

  if (activeSessionKey !== sessionKey) {
    setActiveSessionKey(sessionKey)
    syncFromSettings(settings)
  }

  useEffect(() => {
    setActiveSessionKey(sessionKey)
    syncFromSettings(settings)
  }, [sessionKey])

  function toggleInterval(days: number, enabled: boolean) {
    const nextSet = new Set(intervals)
    if (enabled) {
      nextSet.add(days)
    } else {
      nextSet.delete(days)
    }
    setIntervals(Array.from(nextSet).sort((a, b) => b - a))
    HapticFeedback.selection()
  }

  function addCustomInterval() {
    if (customOffset < 1 || customOffset > 365) return
    const nextSet = new Set(intervals)
    nextSet.add(customOffset)
    setIntervals(Array.from(nextSet).sort((a, b) => b - a))
    HapticFeedback.notificationSuccess()
  }

  function handleResetDefaults() {
    const defaults = createDefaultSettings()
    setNotificationsEnabled(true)
    setIntervals([...DEFAULT_REMINDER_INTERVALS])
    setTimeMs(
      new Date(2026, 0, 1, defaults.reminderHour, defaults.reminderMinute, 0, 0).getTime()
    )
    HapticFeedback.selection()
  }

  function handleSave() {
    const timeDate = new Date(timeMs)
    onSave({
      notificationsEnabled,
      reminderIntervalsDays: [...intervals].sort((a, b) => b - a),
      reminderHour: timeDate.getHours(),
      reminderMinute: timeDate.getMinutes(),
      showProgressBars,
    })
  }

  const customExtras = intervals.filter(
    (d) => !PRESET_OFFSETS.some((preset) => preset.days === d)
  )

  return (
    <List
      listStyle="insetGroup"
      navigationTitle="Reminders & Display"
      navigationBarTitleDisplayMode="inline"
      toolbar={{
        cancellationAction: (
          <Button
            title="Cancel"
            action={() => {
              syncFromSettings(settings)
              onClose()
            }}
          />
        ),
        confirmationAction: (
          <Button title="Save" fontWeight="semibold" action={handleSave} />
        ),
      }}
    >
        <Section
          header={<Text>Local Expiration Notifications</Text>}
          footer={
            <Text>
              Notifications are scheduled locally on your device and rescheduled automatically whenever SIM plans change.
            </Text>
          }
        >
          <Toggle
            title="Enable Expiration Reminders"
            systemImage="bell.badge.fill"
            value={notificationsEnabled}
            onChanged={setNotificationsEnabled}
          />

          <DatePicker
            title="Reminder Time"
            displayedComponents={["hourAndMinute"]}
            value={timeMs}
            onChanged={setTimeMs}
          />

          {lastScheduledCount !== null ? (
            <HStack spacing={8} alignment="center">
              <Image systemName="checkmark.circle" foregroundStyle="secondaryLabel" />
              <Text font="footnote" foregroundStyle="secondaryLabel" monospacedDigit>
                {`${lastScheduledCount} upcoming local ${lastScheduledCount === 1 ? "reminder" : "reminders"} active`}
              </Text>
            </HStack>
          ) : null}
        </Section>

        {notificationsEnabled ? (
          <>
            <Section
              header={<Text>Default Reminder Intervals</Text>}
              footer={
                <Text>
                  You can also mute notifications for individual SIM cards inside each SIM editor or long-press menu.
                </Text>
              }
            >
              {PRESET_OFFSETS.map((item) => (
                <Toggle
                  key={String(item.days)}
                  title={item.label}
                  value={intervals.includes(item.days)}
                  onChanged={(val) => toggleInterval(item.days, val)}
                />
              ))}
            </Section>

            <Section
              header={<Text>Custom Reminder Interval</Text>}
              footer={<Text>Add extra lead times such as 14, 45, or 60 days before expiration.</Text>}
            >
              <Stepper
                title={`Custom Lead Time: ${customOffset} ${customOffset === 1 ? "day" : "days"} before`}
                onIncrement={() => setCustomOffset(Math.min(180, customOffset + 1))}
                onDecrement={() => setCustomOffset(Math.max(1, customOffset - 1))}
              />
              <Button
                title={`Add ${customOffset}-Day Reminder`}
                systemImage="plus.circle"
                disabled={intervals.includes(customOffset)}
                action={addCustomInterval}
              />

              {customExtras.map((days) => (
                <HStack key={String(days)} spacing={8} alignment="center">
                  <Text monospacedDigit>{`${days} Days Before`}</Text>
                  <Spacer />
                  <Button
                    title="Remove"
                    role="destructive"
                    buttonStyle="borderless"
                    action={() => toggleInterval(days, false)}
                  />
                </HStack>
              ))}

              <Button
                title="Reset Intervals to Default (30d, 7d, 3d, 1d, Day of)"
                systemImage="arrow.counterclockwise"
                action={handleResetDefaults}
              />
            </Section>
          </>
        ) : null}

        <Section
          header={<Text>Visual Appearance</Text>}
          footer={
            <Text>
              Displays subtle linear validity progress bars in the management list and Large (4×4) widget.
            </Text>
          }
        >
          <Toggle
            key={`progress-bars-${sessionKey}`}
            title="Show Validity Progress Bars"
            systemImage="chart.bar.xaxis"
            value={showProgressBars}
            onChanged={setShowProgressBars}
          />
        </Section>
      </List>
  )
}
