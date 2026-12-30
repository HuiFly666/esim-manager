import {
  Button,
  Divider,
  HStack,
  Image,
  List,
  Menu,
  Navigation,
  NavigationStack,
  Picker,
  Script,
  Section,
  Spacer,
  Text,
  VStack,
  Widget,
  type WidgetFamily,
  useEffect,
  useRef,
  useState,
} from "scripting"
import { ImportExportSheet } from "./components/ImportExportSheet"
import { ReminderSettingsSheet } from "./components/ReminderSettingsSheet"
import { SimEditorSheet } from "./components/SimEditorSheet"
import { SimRowView } from "./components/SimRowView"
import {
  type AppSettings,
  type SimPlan,
  createEmptyPlan,
  findCountryByCode,
  generatePlanId,
} from "./models"
import {
  formatReminderIntervalsSummary,
  syncExpirationNotifications,
} from "./services/notifications"
import { loadPlans, loadSettings, savePlans, saveSettings } from "./storage"
import { statusColorForTier } from "./theme"
import {
  applyManualRenewal,
  calculatePlanStatus,
  cleanPhoneDigits,
  computePortfolioStats,
  computeWidgetLayoutMetrics,
  formatFullInternationalNumber,
  formatLocalDateKey,
  formatMaskedPhoneNumber,
  normalizeWidgetFamily,
  sortPlansByOrder,
  sortPlansByUrgency,
} from "./utils"

type ListFilter = "all" | "attention" | "active" | "not_set"

interface EditorSessionState {
  plan: SimPlan
  isNew: boolean
  sessionKey: string
}

function ESimManagerApp() {
  const dismiss = Navigation.useDismiss()
  const sheetSeqRef = useRef<number>(0)

  const [plans, setPlans] = useState<SimPlan[]>(() =>
    loadPlans({ persistMigration: true })
  )
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings())
  const [searchQuery, setSearchQuery] = useState<string>("")
  const [filter, setFilter] = useState<ListFilter>("all")
  const [isReordering, setIsReordering] = useState<boolean>(false)

  // Modal sheets & dialogs — each presentation receives a monotonic sessionKey
  // so Scripting's sheet container always mounts a clean form instance.
  const [editorState, setEditorState] = useState<EditorSessionState | null>(() => {
    const queryParams = Script.queryParameters as Record<string, unknown> | undefined
    if (!queryParams) return null
    const initialPlans = loadPlans({ persistMigration: false })
    const queryPlanId =
      typeof queryParams.planId === "string" ? queryParams.planId.trim() : ""
    if (queryPlanId) {
      const matched = initialPlans.find((p) => p.id === queryPlanId)
      if (matched) {
        return {
          plan: { ...matched },
          isNew: false,
          sessionKey: `edit_${matched.id}_init`,
        }
      }
    }
    if (queryParams.action === "add") {
      const fresh = createEmptyPlan(initialPlans.length, new Date())
      return {
        plan: fresh,
        isNew: true,
        sessionKey: `add_${fresh.id}_init`,
      }
    }
    return null
  })
  const [reminderSessionKey, setReminderSessionKey] = useState<string | null>(null)
  const [backupSessionKey, setBackupSessionKey] = useState<string | null>(null)
  const [planToDelete, setPlanToDelete] = useState<SimPlan | null>(null)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState<boolean>(false)

  const [bannerMessage, setBannerMessage] = useState<string>("")
  const [scheduledReminderCount, setScheduledReminderCount] = useState<number | null>(
    null
  )

  useEffect(() => {
    let cancelled = false
    void syncExpirationNotifications(plans, settings, new Date()).then((res) => {
      if (!cancelled) {
        setScheduledReminderCount(res.scheduledCount)
      }
    })
    return () => {
      cancelled = true
    }
  }, [])

  function commitPlans(nextRaw: readonly SimPlan[], feedback?: string) {
    const ordered = sortPlansByOrder(nextRaw)
    if (!savePlans(ordered)) {
      void Dialog.alert({
        title: "Save Failed",
        message: "Could not persist SIM plans to local storage. Please retry.",
      })
      return
    }
    setPlans(ordered)
    Widget.reloadAll()
    if (feedback) {
      setBannerMessage(feedback)
    }
    void syncExpirationNotifications(ordered, settings, new Date()).then((res) => {
      setScheduledReminderCount(res.scheduledCount)
    })
  }

  function commitSettings(nextSettings: AppSettings, feedback?: string) {
    saveSettings(nextSettings)
    setSettings(nextSettings)
    Widget.reloadAll()
    if (feedback) {
      setBannerMessage(feedback)
    }
    void syncExpirationNotifications(plans, nextSettings, new Date()).then((res) => {
      setScheduledReminderCount(res.scheduledCount)
    })
  }

  function nextSheetSessionToken(prefix: string): string {
    sheetSeqRef.current += 1
    return `${prefix}_${sheetSeqRef.current}_${Date.now().toString(36)}`
  }

  function openAddPlan() {
    setIsReordering(false)
    const freshPlan = createEmptyPlan(plans.length, new Date())
    setEditorState({
      plan: freshPlan,
      isNew: true,
      sessionKey: nextSheetSessionToken(`add_${freshPlan.id}`),
    })
  }

  function openEditPlan(plan: SimPlan) {
    setIsReordering(false)
    const latest = plans.find((p) => p.id === plan.id) ?? plan
    setEditorState({
      plan: { ...latest },
      isNew: false,
      sessionKey: nextSheetSessionToken(`edit_${latest.id}`),
    })
  }

  function openReminderSheet() {
    setReminderSessionKey(nextSheetSessionToken("reminder"))
  }

  function openBackupSheet() {
    setBackupSessionKey(nextSheetSessionToken("backup"))
  }

  function handleSaveFromEditor(saved: SimPlan) {
    const exists = plans.some((p) => p.id === saved.id)
    const next = exists
      ? plans.map((p) => (p.id === saved.id ? saved : p))
      : [...plans, { ...saved, sortOrder: plans.length }]
    setEditorState(null)
    commitPlans(next, exists ? `Updated ${saved.name}.` : `Added ${saved.name}.`)
  }

  function handleSaveAndAddAnother(saved: SimPlan) {
    const exists = plans.some((p) => p.id === saved.id)
    const next = exists
      ? plans.map((p) => (p.id === saved.id ? saved : p))
      : [...plans, { ...saved, sortOrder: plans.length }]
    commitPlans(next, exists ? `Updated ${saved.name}.` : `Added ${saved.name}.`)

    const freshPlan = createEmptyPlan(next.length, new Date())
    setEditorState({
      plan: freshPlan,
      isNew: true,
      sessionKey: nextSheetSessionToken(`add_${freshPlan.id}`),
    })
  }

  function handleDeleteConfirmed(target: SimPlan) {
    const next = plans.filter((p) => p.id !== target.id)
    setEditorState(null)
    setPlanToDelete(null)
    setShowDeleteConfirm(false)
    HapticFeedback.notificationSuccess()
    commitPlans(next, `Deleted ${target.name}.`)
  }

  function handleDuplicatePlan(plan: SimPlan) {
    const copy: SimPlan = {
      ...plan,
      id: generatePlanId(plans.length),
      name: `${plan.name} Copy`,
      sortOrder: plan.sortOrder + 1,
    }
    const idx = plans.findIndex((p) => p.id === plan.id)
    const next = [...plans]
    next.splice(idx >= 0 ? idx + 1 : next.length, 0, copy)
    HapticFeedback.notificationSuccess()
    commitPlans(next, `Duplicated ${plan.name}.`)
  }

  function handleMovePlan(plan: SimPlan, delta: -1 | 1) {
    const idx = plans.findIndex((p) => p.id === plan.id)
    const targetIdx = idx + delta
    if (idx < 0 || targetIdx < 0 || targetIdx >= plans.length) return
    const next = [...plans]
    const [moved] = next.splice(idx, 1)
    next.splice(targetIdx, 0, moved)
    HapticFeedback.selection()
    commitPlans(next)
  }

  function handleMovePlanToEdge(plan: SimPlan, edge: "top" | "bottom") {
    const idx = plans.findIndex((p) => p.id === plan.id)
    if (idx < 0) return
    const targetIdx = edge === "top" ? 0 : plans.length - 1
    if (idx === targetIdx) return
    const next = [...plans]
    const [moved] = next.splice(idx, 1)
    next.splice(targetIdx, 0, moved)
    HapticFeedback.selection()
    commitPlans(
      next,
      `Moved ${plan.name} to ${edge === "top" ? "top" : "bottom"} of widget order.`
    )
  }

  function handleSortPlansByUrgency() {
    if (plans.length <= 1) return
    const sorted = sortPlansByUrgency(plans, new Date()).map(
      ({ plan }, normalizedIdx) => ({
        ...plan,
        sortOrder: normalizedIdx,
      })
    )
    HapticFeedback.notificationSuccess()
    commitPlans(sorted, "Sorted SIM cards by expiration urgency.")
  }

  function handleCopyFullNumber(plan: SimPlan) {
    const full = formatFullInternationalNumber(plan)
    if (!full) return
    void Pasteboard.setString(full)
    HapticFeedback.notificationSuccess()
    setBannerMessage(`Copied full international number for ${plan.name}.`)
  }

  function handleManualRenew(plan: SimPlan) {
    const renewed = applyManualRenewal(plan, new Date())
    const next = plans.map((p) => (p.id === plan.id ? renewed : p))
    const newStatus = calculatePlanStatus(renewed, new Date())
    HapticFeedback.notificationSuccess()
    commitPlans(
      next,
      `Recorded renewal for ${plan.name} (${newStatus.shortLabel}${newStatus.expiryDisplay ? ` · until ${newStatus.expiryDisplay}` : ""}).`
    )
  }

  function handleResetStartToday(plan: SimPlan) {
    const todayStr = formatLocalDateKey(new Date())
    const updated: SimPlan = {
      ...plan,
      startDay: todayStr,
      periodDays: plan.periodDays >= 1 ? plan.periodDays : 30,
    }
    const next = plans.map((p) => (p.id === plan.id ? updated : p))
    HapticFeedback.notificationSuccess()
    commitPlans(next, `Reset ${plan.name} start day to today (${todayStr}).`)
  }

  function handleToggleAutoRenew(plan: SimPlan) {
    const updated: SimPlan = { ...plan, autoRenew: !plan.autoRenew }
    const next = plans.map((p) => (p.id === plan.id ? updated : p))
    HapticFeedback.selection()
    commitPlans(
      next,
      `${updated.autoRenew ? "Enabled" : "Disabled"} projected auto-renew for ${plan.name}.`
    )
  }

  function handleTogglePlanReminder(plan: SimPlan) {
    const updated: SimPlan = {
      ...plan,
      notificationEnabled: !plan.notificationEnabled,
    }
    const next = plans.map((p) => (p.id === plan.id ? updated : p))
    HapticFeedback.selection()
    commitPlans(
      next,
      `${updated.notificationEnabled ? "Enabled" : "Muted"} reminders for ${plan.name}.`
    )
  }

  async function handlePreviewWidget(family: WidgetFamily) {
    const kind = normalizeWidgetFamily(family)
    const perPage =
      kind === "accessory"
        ? 2
        : computeWidgetLayoutMetrics(kind).perPage
    const totalPages = Math.max(1, Math.ceil(plans.length / perPage))

    try {
      if (totalPages > 1) {
        const options: Record<string, string> = {}
        for (let p = 1; p <= totalPages; p += 1) {
          options[`Page ${p}`] = JSON.stringify({ page: p, preview: true })
        }
        await Widget.preview({
          family,
          parameters: {
            options,
            default: "Page 1",
          },
        })
      } else {
        await Widget.preview({ family })
      }
    } catch (err) {
      await Dialog.alert({
        title: "Widget Preview Unavailable",
        message: err instanceof Error ? err.message : String(err),
      })
    }
  }

  const now = new Date()
  const stats = computePortfolioStats(plans, now)
  const keyword = searchQuery.trim().toLowerCase()

  const decoratedPlans = plans.map((plan, index) => ({
    plan,
    status: calculatePlanStatus(plan, now),
    index,
  }))

  const visiblePlans = decoratedPlans.filter(({ plan, status }) => {
    if (!isReordering) {
      if (filter === "attention") {
        const isAttn =
          status.kind === "expired" ||
          status.kind === "today" ||
          (status.kind === "active" &&
            status.daysRemaining !== null &&
            status.daysRemaining <= 7)
        if (!isAttn) return false
      } else if (filter === "active") {
        if (
          status.kind !== "active" &&
          status.kind !== "today" &&
          status.kind !== "future"
        ) {
          return false
        }
      } else if (filter === "not_set") {
        if (status.kind !== "not_set" && status.kind !== "invalid") {
          return false
        }
      }
    }

    if (!keyword) return true
    const countryName = findCountryByCode(plan.countryCode)?.name.toLowerCase() ?? ""
    const masked = formatMaskedPhoneNumber(plan, "verbose").toLowerCase()
    const fullIntl = formatFullInternationalNumber(plan).toLowerCase()
    const keywordDigits = cleanPhoneDigits(keyword)
    const last4 = plan.phone.slice(-4).toLowerCase()

    return (
      plan.name.toLowerCase().includes(keyword) ||
      plan.countryCode.toLowerCase().includes(keyword) ||
      countryName.includes(keyword) ||
      plan.prefix.toLowerCase().includes(keyword) ||
      masked.includes(keyword) ||
      (fullIntl.length > 0 && fullIntl.includes(keyword)) ||
      (keywordDigits.length >= 2 && plan.phone.includes(keywordDigits)) ||
      (last4.length > 0 && last4.includes(keyword)) ||
      plan.notes.toLowerCase().includes(keyword) ||
      status.shortLabel.toLowerCase().includes(keyword)
    )
  })

  const canReorder =
    plans.length > 1 && filter === "all" && searchQuery.trim().length === 0

  return (
    <NavigationStack>
      <List
        listStyle="insetGroup"
        navigationTitle="eSIM Manager"
        navigationBarTitleDisplayMode="large"
        searchable={{
          value: searchQuery,
          onChanged: (val) => {
            setSearchQuery(val)
            if (val.trim()) setIsReordering(false)
          },
          prompt: "Search carrier, country, prefix, last 4, or notes",
        }}
        toolbar={{
          topBarLeading: (
            <Button title="Close" action={() => dismiss()} />
          ),
          topBarTrailing: isReordering ? (
            <Button
              title="Done"
              fontWeight="semibold"
              action={() => setIsReordering(false)}
            />
          ) : (
            <HStack spacing={12} alignment="center">
              <Menu label={<Image systemName="ellipsis.circle" />}>
                <Button
                  title="Preview Medium Widget (4×2)"
                  systemImage="rectangle.grid.1x2"
                  action={() => void handlePreviewWidget("systemMedium")}
                />
                <Button
                  title="Preview Small Widget (2×2)"
                  systemImage="square.grid.2x2"
                  action={() => void handlePreviewWidget("systemSmall")}
                />
                <Button
                  title="Preview Large Widget (4×4)"
                  systemImage="rectangle.grid.2x2"
                  action={() => void handlePreviewWidget("systemLarge")}
                />
                <Divider />
                {canReorder ? (
                  <>
                    <Button
                      title="Reorder SIM Cards"
                      systemImage="arrow.up.arrow.down"
                      action={() => setIsReordering(true)}
                    />
                    <Button
                      title="Sort Order by Urgency"
                      systemImage="sparkles"
                      action={handleSortPlansByUrgency}
                    />
                  </>
                ) : null}
                <Button
                  title="Reminders & Display…"
                  systemImage="bell.badge"
                  action={openReminderSheet}
                />
                <Button
                  title="Backup & Restore (JSON)…"
                  systemImage="arrow.up.arrow.down.square"
                  action={openBackupSheet}
                />
              </Menu>

              <Button action={openAddPlan}>
                <Image systemName="plus" fontWeight="semibold" />
              </Button>
            </HStack>
          ),
        }}
        sheet={[
          {
            isPresented: editorState !== null,
            onChanged: (presented) => {
              if (!presented) setEditorState(null)
            },
            content: editorState ? (
              <NavigationStack>
                <SimEditorSheet
                  key={editorState.sessionKey}
                  sessionKey={editorState.sessionKey}
                  initialPlan={editorState.plan}
                  isNew={editorState.isNew}
                  onSave={handleSaveFromEditor}
                  onSaveAndAddAnother={handleSaveAndAddAnother}
                  onCancel={() => setEditorState(null)}
                  onDelete={(target) => handleDeleteConfirmed(target)}
                />
              </NavigationStack>
            ) : (
              <VStack />
            ),
          },
          {
            isPresented: reminderSessionKey !== null,
            onChanged: (presented) => {
              if (!presented) setReminderSessionKey(null)
            },
            content: reminderSessionKey ? (
              <NavigationStack>
                <ReminderSettingsSheet
                  key={reminderSessionKey}
                  sessionKey={reminderSessionKey}
                  settings={settings}
                  lastScheduledCount={scheduledReminderCount}
                  onSave={(next) => {
                    setReminderSessionKey(null)
                    commitSettings(next, "Updated reminder & display preferences.")
                  }}
                  onClose={() => setReminderSessionKey(null)}
                />
              </NavigationStack>
            ) : (
              <VStack />
            ),
          },
          {
            isPresented: backupSessionKey !== null,
            onChanged: (presented) => {
              if (!presented) setBackupSessionKey(null)
            },
            content: backupSessionKey ? (
              <NavigationStack>
                <ImportExportSheet
                  key={backupSessionKey}
                  sessionKey={backupSessionKey}
                  plans={plans}
                  settings={settings}
                  onApplyImport={(importedPlans, importedSettings) => {
                    if (importedSettings) {
                      saveSettings(importedSettings)
                      setSettings(importedSettings)
                    }
                    commitPlans(
                      importedPlans,
                      `Library updated (${importedPlans.length} SIMs).`
                    )
                  }}
                  onClose={() => setBackupSessionKey(null)}
                />
              </NavigationStack>
            ) : (
              <VStack />
            ),
          },
        ]}
        confirmationDialog={{
          title: planToDelete ? `Delete "${planToDelete.name}"?` : "Delete SIM?",
          titleVisibility: "visible",
          isPresented: showDeleteConfirm,
          onChanged: (open) => {
            setShowDeleteConfirm(open)
            if (!open) setPlanToDelete(null)
          },
          message: (
            <Text>
              This permanently removes the SIM record and cancels its scheduled local expiration reminders.
            </Text>
          ),
          actions: (
            <>
              <Button
                title="Delete SIM"
                role="destructive"
                action={() => {
                  if (planToDelete) {
                    handleDeleteConfirmed(planToDelete)
                  }
                }}
              />
              <Button
                title="Cancel"
                role="cancel"
                action={() => {
                  setShowDeleteConfirm(false)
                  setPlanToDelete(null)
                }}
              />
            </>
          ),
        }}
      >
        {/* Portfolio Status Summary & Filter Strip */}
        <Section>
          <HStack spacing={10} alignment="center" padding={{ vertical: 2 }}>
            <VStack alignment="leading" spacing={2} frame={{ maxWidth: "infinity", alignment: "leading" }}>
              <Text font="caption2" foregroundStyle="secondaryLabel">
                TOTAL
              </Text>
              <Text font="title3" fontWeight="semibold" monospacedDigit>
                {String(stats.total)}
              </Text>
            </VStack>

            <VStack alignment="leading" spacing={2} frame={{ maxWidth: "infinity", alignment: "leading" }}>
              <Text font="caption2" foregroundStyle="secondaryLabel">
                ACTIVE
              </Text>
              <Text
                font="title3"
                fontWeight="semibold"
                monospacedDigit
                foregroundStyle={statusColorForTier("healthy")}
              >
                {String(stats.active)}
              </Text>
            </VStack>

            <VStack alignment="leading" spacing={2} frame={{ maxWidth: "infinity", alignment: "leading" }}>
              <Text font="caption2" foregroundStyle="secondaryLabel">
                DUE ≤7D
              </Text>
              <Text
                font="title3"
                fontWeight="semibold"
                monospacedDigit
                foregroundStyle={
                  stats.expired > 0
                    ? statusColorForTier("expired")
                    : stats.attention > 0
                      ? statusColorForTier("amber")
                      : "secondaryLabel"
                }
              >
                {String(stats.attention)}
              </Text>
            </VStack>

            <VStack alignment="leading" spacing={2} frame={{ maxWidth: "infinity", alignment: "leading" }}>
              <Text font="caption2" foregroundStyle="secondaryLabel">
                NOT SET
              </Text>
              <Text
                font="title3"
                fontWeight="semibold"
                monospacedDigit
                foregroundStyle="secondaryLabel"
              >
                {String(stats.notSet)}
              </Text>
            </VStack>
          </HStack>

          {!isReordering ? (
            <Picker
              title="Filter"
              pickerStyle="segmented"
              value={filter}
              onChanged={(val) => {
                if (
                  val === "all" ||
                  val === "attention" ||
                  val === "active" ||
                  val === "not_set"
                ) {
                  setFilter(val)
                }
              }}
            >
              <Text tag="all">All</Text>
              <Text tag="attention">Due Soon</Text>
              <Text tag="active">Active</Text>
              <Text tag="not_set">Not Set</Text>
            </Picker>
          ) : null}
        </Section>

        {bannerMessage ? (
          <Section>
            <HStack spacing={8} alignment="center">
              <Image
                systemName="checkmark.circle.fill"
                foregroundStyle="systemGreen"
              />
              <Text font="footnote" foregroundStyle="secondaryLabel" frame={{ maxWidth: "infinity", alignment: "leading" }}>
                {bannerMessage}
              </Text>
              <Button
                buttonStyle="plain"
                action={() => setBannerMessage("")}
              >
                <Image systemName="xmark.circle.fill" foregroundStyle="tertiaryLabel" />
              </Button>
            </HStack>
          </Section>
        ) : null}

        {/* SIM Cards List Section */}
        <Section
          header={
            <HStack spacing={6} alignment="center">
              <Text>
                {isReordering
                  ? "Reorder SIM Cards (Widget Order)"
                  : filter === "all"
                    ? "SIM Cards"
                    : "Filtered SIM Cards"}
              </Text>
              <Spacer />
              {isReordering && plans.length > 1 ? (
                <Button
                  title="Sort by Urgency"
                  buttonStyle="plain"
                  font="caption"
                  foregroundStyle="accentColor"
                  action={handleSortPlansByUrgency}
                />
              ) : null}
              {canReorder && !isReordering ? (
                <Button
                  title="Reorder"
                  buttonStyle="plain"
                  font="caption"
                  foregroundStyle="accentColor"
                  action={() => setIsReordering(true)}
                />
              ) : null}
            </HStack>
          }
          footer={
            plans.length > 0 ? (
              <Text>
                {isReordering
                  ? "Use the arrows to adjust the display order used by the Medium and Large Home Screen widgets."
                  : "Tap a SIM to edit full details. Swipe right to copy its full number or record a renewal; long-press for all quick actions."}
              </Text>
            ) : undefined
          }
        >
          {visiblePlans.length === 0 ? (
            <VStack
              alignment="center"
              spacing={8}
              padding={{ vertical: 20 }}
              frame={{ maxWidth: "infinity" }}
            >
              <Image
                systemName={plans.length === 0 ? "simcard.2" : "magnifyingglass"}
                font={28}
                foregroundStyle="tertiaryLabel"
              />
              <Text font="subheadline" fontWeight="semibold" foregroundStyle="secondaryLabel">
                {plans.length === 0
                  ? "No SIM Cards Yet"
                  : "No Matching SIM Cards"}
              </Text>
              <Text font="footnote" foregroundStyle="tertiaryLabel">
                {plans.length === 0
                  ? "Tap + in the top-right corner to add your first eSIM or physical SIM."
                  : "Try clearing the search query or switching the filter above."}
              </Text>
              {plans.length === 0 ? (
                <Button
                  title="Add SIM Card"
                  systemImage="plus.circle.fill"
                  buttonStyle="borderedProminent"
                  action={openAddPlan}
                />
              ) : null}
            </VStack>
          ) : (
            visiblePlans.map(({ plan, status, index }) => (
              <SimRowView
                key={plan.id}
                plan={plan}
                status={status}
                index={index}
                totalCount={plans.length}
                isReordering={isReordering}
                showProgressBar={settings.showProgressBars}
                globalNotificationsEnabled={settings.notificationsEnabled}
                onEdit={openEditPlan}
                onCopyFullNumber={handleCopyFullNumber}
                onManualRenew={handleManualRenew}
                onResetStartToday={handleResetStartToday}
                onToggleAutoRenew={handleToggleAutoRenew}
                onToggleNotification={handleTogglePlanReminder}
                onDuplicate={handleDuplicatePlan}
                onMoveUp={(p) => handleMovePlan(p, -1)}
                onMoveDown={(p) => handleMovePlan(p, 1)}
                onMoveToTop={(p) => handleMovePlanToEdge(p, "top")}
                onMoveToBottom={(p) => handleMovePlanToEdge(p, "bottom")}
                onRequestDelete={(p) => {
                  setPlanToDelete(p)
                  setShowDeleteConfirm(true)
                }}
              />
            ))
          )}
        </Section>

        {/* Home Screen Widgets Section */}
        <Section
          header={<Text>Home Screen Widgets</Text>}
          footer={
            <Text>
              Medium shows 4 SIMs per page; Large shows 6–7 depending on device height; Small highlights 2 urgent SIMs. When you have more SIMs than fit on screen, tap the ▲ / ▼ controls right on the Home Screen widget to flip pages.
            </Text>
          }
        >
          <Button
            title="Preview Medium Widget (4×2)"
            systemImage="rectangle.grid.1x2"
            action={() => void handlePreviewWidget("systemMedium")}
          />
          <Button
            title="Preview Small Widget (2×2)"
            systemImage="square.grid.2x2"
            action={() => void handlePreviewWidget("systemSmall")}
          />
          <Button
            title="Preview Large Widget (4×4)"
            systemImage="rectangle.grid.2x2"
            action={() => void handlePreviewWidget("systemLarge")}
          />
        </Section>

        {/* Preferences & Data Portability Section */}
        <Section
          header={<Text>Notifications & Data Backup</Text>}
          footer={
            <Text>
              All SIM records stay locally on your device. Auto-renew projects upcoming cycle dates only and never performs carrier billing.
            </Text>
          }
        >
          <Button action={openReminderSheet}>
            <HStack spacing={10} alignment="center" frame={{ maxWidth: "infinity" }}>
              <Image systemName="bell.badge" foregroundStyle="accentColor" />
              <Text foregroundStyle="label">Expiration Reminders</Text>
              <Spacer />
              <Text
                font="footnote"
                foregroundStyle="secondaryLabel"
                lineLimit={1}
                minScaleFactor={0.8}
              >
                {formatReminderIntervalsSummary(settings)}
              </Text>
              <Image
                systemName="chevron.right"
                font={12}
                foregroundStyle="tertiaryLabel"
              />
            </HStack>
          </Button>

          <Button action={openBackupSheet}>
            <HStack spacing={10} alignment="center" frame={{ maxWidth: "infinity" }}>
              <Image
                systemName="arrow.up.arrow.down.square"
                foregroundStyle="accentColor"
              />
              <Text foregroundStyle="label">Export & Import JSON</Text>
              <Spacer />
              <Text font="footnote" foregroundStyle="secondaryLabel" monospacedDigit>
                {`${plans.length} ${plans.length === 1 ? "record" : "records"}`}
              </Text>
              <Image
                systemName="chevron.right"
                font={12}
                foregroundStyle="tertiaryLabel"
              />
            </HStack>
          </Button>
        </Section>
      </List>
    </NavigationStack>
  )
}

async function main() {
  try {
    await Navigation.present({ element: <ESimManagerApp /> })
  } finally {
    Script.exit()
  }
}

void main()
