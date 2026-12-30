import {
  Button,
  Divider,
  Group,
  HStack,
  Image,
  ProgressView,
  Spacer,
  Text,
  VStack,
} from "scripting"
import { findCountryByCode, type PlanComputedStatus, type SimPlan } from "../models"
import { WIDGET_THEME, statusBadgeBgForTier, statusColorForTier } from "../theme"
import { formatFullInternationalNumber, formatMaskedPhoneNumber } from "../utils"

export interface SimRowViewProps {
  plan: SimPlan
  status: PlanComputedStatus
  index: number
  totalCount: number
  isReordering: boolean
  showProgressBar: boolean
  globalNotificationsEnabled: boolean
  onEdit: (plan: SimPlan) => void
  onCopyFullNumber: (plan: SimPlan) => void
  onManualRenew: (plan: SimPlan) => void
  onResetStartToday: (plan: SimPlan) => void
  onToggleAutoRenew: (plan: SimPlan) => void
  onToggleNotification: (plan: SimPlan) => void
  onDuplicate: (plan: SimPlan) => void
  onMoveUp: (plan: SimPlan) => void
  onMoveDown: (plan: SimPlan) => void
  onMoveToTop?: (plan: SimPlan) => void
  onMoveToBottom?: (plan: SimPlan) => void
  onRequestDelete: (plan: SimPlan) => void
}

export function SimRowView(props: SimRowViewProps) {
  const {
    plan,
    status,
    index,
    totalCount,
    isReordering,
    showProgressBar,
    globalNotificationsEnabled,
  } = props

  const maskedNumber = formatMaskedPhoneNumber(plan, "verbose")
  const fullNumber = formatFullInternationalNumber(plan)
  const hasCopyableNumber = fullNumber.length > 0
  const countryInfo = findCountryByCode(plan.countryCode)
  const countryLabel = countryInfo ? countryInfo.name : plan.countryCode || "International"

  const rowContent = (
    <VStack
      alignment="leading"
      spacing={6}
      padding={{ vertical: 4 }}
      frame={{ maxWidth: "infinity", alignment: "leading" }}
    >
      {/* Top Line: Flag + Carrier Name + Metadata Icons + Countdown Pill */}
      <HStack spacing={8} alignment="center" frame={{ maxWidth: "infinity" }}>
        <Text font={20} lineLimit={1}>
          {plan.flag}
        </Text>

        <VStack alignment="leading" spacing={1.5} frame={{ maxWidth: "infinity", alignment: "leading" }}>
          <HStack spacing={5} alignment="center">
            <Text
              font="body"
              fontWeight="semibold"
              foregroundStyle={WIDGET_THEME.textPrimary}
              lineLimit={1}
            >
              {plan.name}
            </Text>
            {plan.autoRenew && status.kind !== "not_set" ? (
              <Image
                systemName="arrow.triangle.2.circlepath"
                font={11}
                foregroundStyle="secondaryLabel"
              />
            ) : null}
            {globalNotificationsEnabled && !plan.notificationEnabled ? (
              <Image
                systemName="bell.slash.fill"
                font={10.5}
                foregroundStyle="tertiaryLabel"
              />
            ) : null}
          </HStack>

          <Text
            font="footnote"
            monospacedDigit
            foregroundStyle="secondaryLabel"
            lineLimit={1}
          >
            {maskedNumber}
          </Text>
        </VStack>

        {isReordering ? (
          <HStack spacing={6} alignment="center">
            <Button
              buttonStyle="bordered"
              disabled={index <= 0}
              action={() => props.onMoveUp(plan)}
            >
              <Image systemName="chevron.up" font={12} fontWeight="semibold" />
            </Button>
            <Button
              buttonStyle="bordered"
              disabled={index >= totalCount - 1}
              action={() => props.onMoveDown(plan)}
            >
              <Image systemName="chevron.down" font={12} fontWeight="semibold" />
            </Button>
          </HStack>
        ) : (
          <VStack alignment="trailing" spacing={3}>
            <Text
              font="footnote"
              fontWeight="semibold"
              monospacedDigit
              foregroundStyle={statusColorForTier(status.tier)}
              padding={{ horizontal: 8, vertical: 3 }}
              background={{
                style: statusBadgeBgForTier(status.tier),
                shape: "capsule",
              }}
              lineLimit={1}
            >
              {status.shortLabel}
            </Text>
          </VStack>
        )}
      </HStack>

      {/* Secondary Line: Country + Expiration / Renewal Date */}
      <HStack spacing={6} alignment="center" frame={{ maxWidth: "infinity" }}>
        <Text font="caption" foregroundStyle="tertiaryLabel" lineLimit={1}>
          {countryLabel}
        </Text>
        {plan.periodDays > 0 && status.kind !== "not_set" ? (
          <Text font="caption" foregroundStyle="tertiaryLabel" monospacedDigit lineLimit={1}>
            {`· ${plan.periodDays}d ${plan.autoRenew ? "auto-renew" : "one-time"}`}
          </Text>
        ) : null}
        <Spacer minLength={6} />
        <Text
          font="caption"
          monospacedDigit
          foregroundStyle="secondaryLabel"
          lineLimit={1}
        >
          {status.kind === "not_set"
            ? "Tap to set schedule"
            : status.expiryDisplay
              ? `${plan.autoRenew && status.kind !== "expired" ? "Renews" : "Expires"} ${status.expiryDisplay}`
              : status.detailLabel}
        </Text>
      </HStack>

      {/* Optional Subtle Validity Progress Bar */}
      {showProgressBar && status.remainingProgress !== null ? (
        <ProgressView
          value={status.remainingProgress}
          total={1}
          progressViewStyle="linear"
          tint={
            status.tier === "expired" || status.tier === "today"
              ? "systemRed"
              : status.tier === "urgent"
                ? "systemOrange"
                : status.tier === "amber"
                  ? "systemYellow"
                  : "systemGreen"
          }
        />
      ) : null}

      {/* Optional Note Preview */}
      {plan.notes.trim().length > 0 ? (
        <HStack spacing={4} alignment="center">
          <Image systemName="note.text" font={10.5} foregroundStyle="tertiaryLabel" />
          <Text font="caption2" foregroundStyle="secondaryLabel" lineLimit={1}>
            {plan.notes.trim()}
          </Text>
        </HStack>
      ) : null}
    </VStack>
  )

  if (isReordering) {
    return rowContent
  }

  const contextMenuItems = (
    <Group>
      <Button
        title="Edit SIM"
        systemImage="pencil"
        action={() => props.onEdit(plan)}
      />
      {hasCopyableNumber ? (
        <Button
          title="Copy Full Phone Number"
          systemImage="doc.on.doc"
          action={() => props.onCopyFullNumber(plan)}
        />
      ) : null}
      <Divider />
      <Button
        title="Record Manual Renewal"
        systemImage="arrow.clockwise"
        action={() => props.onManualRenew(plan)}
      />
      <Button
        title="Reset Start Day to Today"
        systemImage="calendar.badge.clock"
        action={() => props.onResetStartToday(plan)}
      />
      <Button
        title={plan.autoRenew ? "Disable Auto-Renew" : "Enable Auto-Renew"}
        systemImage="arrow.triangle.2.circlepath"
        action={() => props.onToggleAutoRenew(plan)}
      />
      <Button
        title={
          plan.notificationEnabled
            ? "Mute Expiration Reminders"
            : "Enable Expiration Reminders"
        }
        systemImage={plan.notificationEnabled ? "bell.slash" : "bell.badge"}
        action={() => props.onToggleNotification(plan)}
      />
      <Divider />
      <Button
        title="Duplicate SIM"
        systemImage="plus.square.on.square"
        action={() => props.onDuplicate(plan)}
      />
      {index > 1 && props.onMoveToTop ? (
        <Button
          title="Move to Top"
          systemImage="arrow.up.to.line"
          action={() => props.onMoveToTop?.(plan)}
        />
      ) : null}
      {index > 0 ? (
        <Button
          title="Move Up"
          systemImage="arrow.up"
          action={() => props.onMoveUp(plan)}
        />
      ) : null}
      {index < totalCount - 1 ? (
        <Button
          title="Move Down"
          systemImage="arrow.down"
          action={() => props.onMoveDown(plan)}
        />
      ) : null}
      {index < totalCount - 2 && props.onMoveToBottom ? (
        <Button
          title="Move to Bottom"
          systemImage="arrow.down.to.line"
          action={() => props.onMoveToBottom?.(plan)}
        />
      ) : null}
      <Divider />
      <Button
        title="Delete SIM"
        systemImage="trash"
        role="destructive"
        action={() => props.onRequestDelete(plan)}
      />
    </Group>
  )

  return (
    <Button
      action={() => props.onEdit(plan)}
      contextMenu={{ menuItems: contextMenuItems }}
      leadingSwipeActions={{
        allowsFullSwipe: true,
        actions: [
          ...(hasCopyableNumber
            ? [
                <Button
                  key="copy"
                  title="Copy"
                  systemImage="doc.on.doc.fill"
                  tint="systemBlue"
                  action={() => props.onCopyFullNumber(plan)}
                />,
              ]
            : []),
          <Button
            key="renew"
            title="Renew"
            systemImage="arrow.clockwise"
            tint="systemGreen"
            action={() => props.onManualRenew(plan)}
          />,
        ],
      }}
      trailingSwipeActions={{
        allowsFullSwipe: false,
        actions: [
          <Button
            key="delete"
            title="Delete"
            systemImage="trash.fill"
            role="destructive"
            action={() => props.onRequestDelete(plan)}
          />,
          <Button
            key="edit"
            title="Edit"
            systemImage="pencil"
            tint="systemGray"
            action={() => props.onEdit(plan)}
          />,
        ],
      }}
    >
      {rowContent}
    </Button>
  )
}
