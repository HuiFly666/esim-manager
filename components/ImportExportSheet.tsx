import {
  Button,
  HStack,
  Image,
  List,
  Picker,
  Section,
  Spacer,
  Text,
  VStack,
  useEffect,
  useState,
} from "scripting"
import type { AppSettings, SimPlan } from "../models"
import {
  mergeImportedPlans,
  parseAndValidateImportJson,
  serializeBackupJson,
} from "../storage"
import { formatLocalDateKey } from "../utils"

export interface ImportExportSheetProps {
  sessionKey: string
  plans: readonly SimPlan[]
  settings: AppSettings
  onApplyImport: (nextPlans: SimPlan[], nextSettings?: AppSettings) => void
  onClose: () => void
}

export function ImportExportSheet({
  sessionKey,
  plans,
  settings,
  onApplyImport,
  onClose,
}: ImportExportSheetProps) {
  const [activeSessionKey, setActiveSessionKey] = useState<string>(sessionKey)
  const [importMode, setImportMode] = useState<"merge" | "replace">("merge")
  const [statusMessage, setStatusMessage] = useState<string>("")
  const [errorMessage, setErrorMessage] = useState<string>("")
  const [pendingReplacePayload, setPendingReplacePayload] = useState<{
    plans: SimPlan[]
    settings?: AppSettings
    warnings: string[]
  } | null>(null)
  const [showReplaceConfirm, setShowReplaceConfirm] = useState<boolean>(false)

  function resetTransientState() {
    setImportMode("merge")
    setStatusMessage("")
    setErrorMessage("")
    setPendingReplacePayload(null)
    setShowReplaceConfirm(false)
  }

  if (activeSessionKey !== sessionKey) {
    setActiveSessionKey(sessionKey)
    resetTransientState()
  }

  useEffect(() => {
    setActiveSessionKey(sessionKey)
    resetTransientState()
  }, [sessionKey])

  function buildExportFilename(): string {
    const dateStamp = formatLocalDateKey(new Date())
    return `esim-manager-backup-${dateStamp}.json`
  }

  async function handleExportToFiles() {
    setErrorMessage("")
    setStatusMessage("")
    try {
      const json = serializeBackupJson(plans, settings)
      const data = Data.fromString(json)
      if (!data) {
        setErrorMessage("Could not encode backup JSON data.")
        return
      }
      const savedPaths = await DocumentPicker.exportFiles({
        files: [{ data, name: buildExportFilename() }],
      })
      if (Array.isArray(savedPaths) && savedPaths.length > 0) {
        HapticFeedback.notificationSuccess()
        setStatusMessage(
          `Exported ${plans.length} ${plans.length === 1 ? "SIM" : "SIMs"} to Files.`
        )
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : String(err))
    }
  }

  async function handleShareJson() {
    setErrorMessage("")
    setStatusMessage("")
    try {
      const json = serializeBackupJson(plans, settings)
      const tmpPath = `${FileManager.temporaryDirectory}/${buildExportFilename()}`
      await FileManager.writeAsString(tmpPath, json)
      try {
        const shared = await ShareSheet.present([tmpPath])
        if (shared) {
          HapticFeedback.notificationSuccess()
          setStatusMessage("Shared JSON backup successfully.")
        }
      } finally {
        try {
          if (await FileManager.exists(tmpPath)) {
            await FileManager.remove(tmpPath)
          }
        } catch {
          // Ignore temporary file cleanup errors
        }
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : String(err))
    }
  }

  async function handleCopyJsonToClipboard() {
    setErrorMessage("")
    setStatusMessage("")
    try {
      const json = serializeBackupJson(plans, settings)
      await Pasteboard.setString(json)
      HapticFeedback.notificationSuccess()
      setStatusMessage(
        `Copied JSON backup (${plans.length} ${plans.length === 1 ? "SIM" : "SIMs"}) to clipboard.`
      )
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : String(err))
    }
  }

  function processValidatedJsonText(rawJson: string) {
    const validated = parseAndValidateImportJson(rawJson)
    if (importMode === "replace" && plans.length > 0) {
      setPendingReplacePayload(validated)
      setShowReplaceConfirm(true)
      return
    }

    if (importMode === "replace") {
      onApplyImport(validated.plans, validated.settings)
      HapticFeedback.notificationSuccess()
      const warnSuffix =
        validated.warnings.length > 0 ? ` (${validated.warnings[0]})` : ""
      setStatusMessage(
        `Imported ${validated.plans.length} ${validated.plans.length === 1 ? "SIM" : "SIMs"}.${warnSuffix}`
      )
      return
    }

    const { merged, added, updated } = mergeImportedPlans(plans, validated.plans)
    onApplyImport(merged, validated.settings)
    HapticFeedback.notificationSuccess()
    const warnSuffix =
      validated.warnings.length > 0 ? ` Note: ${validated.warnings[0]}` : ""
    setStatusMessage(
      `Import complete: ${added} added, ${updated} updated (${merged.length} total).${warnSuffix}`
    )
  }

  async function handleImportFromFile() {
    setErrorMessage("")
    setStatusMessage("")
    try {
      const picked = await DocumentPicker.pickFiles({
        types: ["public.json", "public.plain-text", "public.text"],
        allowsMultipleSelection: false,
        shouldShowFileExtensions: true,
      })
      const filePath = Array.isArray(picked) && picked.length > 0 ? picked[0] : ""
      if (!filePath) return

      try {
        const content = await FileManager.readAsString(filePath)
        processValidatedJsonText(content)
      } finally {
        try {
          DocumentPicker.stopAcessingSecurityScopedResources()
        } catch {
          // Ignore security-scoped cleanup failure
        }
      }
    } catch (err) {
      HapticFeedback.rigidImpact()
      setErrorMessage(err instanceof Error ? err.message : String(err))
    }
  }

  async function handleImportFromClipboard() {
    setErrorMessage("")
    setStatusMessage("")
    try {
      const text = await Pasteboard.getString()
      if (!text || !text.trim()) {
        setErrorMessage("Clipboard does not contain any JSON text.")
        return
      }
      processValidatedJsonText(text)
    } catch (err) {
      HapticFeedback.rigidImpact()
      setErrorMessage(err instanceof Error ? err.message : String(err))
    }
  }

  return (
    <List
      listStyle="insetGroup"
      navigationTitle="Backup & Restore"
      navigationBarTitleDisplayMode="inline"
      toolbar={{
        confirmationAction: <Button title="Done" fontWeight="semibold" action={onClose} />,
      }}
        confirmationDialog={{
          title: "Replace Existing SIM Plans?",
          titleVisibility: "visible",
          isPresented: showReplaceConfirm,
          onChanged: setShowReplaceConfirm,
          message: (
            <Text>
              {`This will replace your ${plans.length} current SIM ${plans.length === 1 ? "plan" : "plans"} with ${pendingReplacePayload?.plans.length ?? 0} imported ${(pendingReplacePayload?.plans.length ?? 0) === 1 ? "plan" : "plans"}.`}
            </Text>
          ),
          actions: (
            <>
              <Button
                title="Replace All Plans"
                role="destructive"
                action={() => {
                  if (pendingReplacePayload) {
                    onApplyImport(
                      pendingReplacePayload.plans,
                      pendingReplacePayload.settings
                    )
                    HapticFeedback.notificationSuccess()
                    setStatusMessage(
                      `Replaced list with ${pendingReplacePayload.plans.length} imported SIMs.`
                    )
                    setPendingReplacePayload(null)
                  }
                  setShowReplaceConfirm(false)
                }}
              />
              <Button
                title="Cancel"
                role="cancel"
                action={() => {
                  setPendingReplacePayload(null)
                  setShowReplaceConfirm(false)
                }}
              />
            </>
          ),
        }}
      >
        {statusMessage ? (
          <Section>
            <HStack spacing={8} alignment="center">
              <Image systemName="checkmark.circle.fill" foregroundStyle="systemGreen" />
              <Text font="footnote" foregroundStyle="label">
                {statusMessage}
              </Text>
            </HStack>
          </Section>
        ) : null}

        {errorMessage ? (
          <Section>
            <HStack spacing={8} alignment="center">
              <Image
                systemName="exclamationmark.octagon.fill"
                foregroundStyle="systemRed"
              />
              <Text font="footnote" foregroundStyle="systemRed">
                {errorMessage}
              </Text>
            </HStack>
          </Section>
        ) : null}

        <Section
          header={<Text>Export JSON Backup</Text>}
          footer={
            <Text>
              Exports include complete phone numbers for backup portability. Store exported files securely.
            </Text>
          }
        >
          <HStack spacing={8} alignment="center">
            <Text foregroundStyle="secondaryLabel">Current Records</Text>
            <Spacer />
            <Text fontWeight="medium" monospacedDigit>
              {`${plans.length} ${plans.length === 1 ? "SIM" : "SIMs"}`}
            </Text>
          </HStack>

          <Button
            title="Export JSON to Files"
            systemImage="folder.badge.plus"
            action={() => void handleExportToFiles()}
          />
          <Button
            title="Share JSON Backup…"
            systemImage="square.and.arrow.up"
            action={() => void handleShareJson()}
          />
          <Button
            title="Copy JSON to Clipboard"
            systemImage="doc.on.doc"
            action={() => void handleCopyJsonToClipboard()}
          />
        </Section>

        <Section
          header={<Text>Import JSON Backup</Text>}
          footer={
            <Text>
              Merge preserves your existing SIMs and updates matching entries. Replace overwrites the entire list after confirmation. Supports v1, v2, and v3 JSON formats.
            </Text>
          }
        >
          <Picker
            title="Import Strategy"
            pickerStyle="segmented"
            value={importMode}
            onChanged={(val) => {
              if (val === "merge" || val === "replace") {
                setImportMode(val)
              }
            }}
          >
            <Text tag="merge">Merge (Safe)</Text>
            <Text tag="replace">Replace All</Text>
          </Picker>

          <Button
            title="Import JSON from Files…"
            systemImage="square.and.arrow.down"
            action={() => void handleImportFromFile()}
          />
          <Button
            title="Import JSON from Clipboard"
            systemImage="doc.on.clipboard"
            action={() => void handleImportFromClipboard()}
          />
        </Section>

        <Section header={<Text>Schema & Privacy Summary</Text>}>
          <VStack alignment="leading" spacing={4} padding={{ vertical: 2 }}>
            <Text font="caption" foregroundStyle="secondaryLabel">
              • Validates ISO country codes, calling prefixes, phone length, and calendar dates.
            </Text>
            <Text font="caption" foregroundStyle="secondaryLabel">
              • Never stores static expiration dates or account balances.
            </Text>
            <Text font="caption" foregroundStyle="secondaryLabel">
              • Automatically recalculates cycles and reschedules local reminders after import.
            </Text>
          </VStack>
        </Section>
      </List>
  )
}
