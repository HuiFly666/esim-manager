import {
  Capsule,
  HStack,
  Image,
  Rectangle,
  RoundedRectangle,
  Spacer,
  Text,
  VStack,
  type VirtualNode,
  ZStack,
  type WidgetDisplaySize,
  type WidgetFamily,
} from "scripting"
import type { PlanComputedStatus, SimPlan } from "../models"
import { WIDGET_THEME, roundedShape, statusBadgeBgForTier, statusColorForTier } from "../theme"
import {
  type PortfolioStats,
  calculatePlanStatus,
  computePortfolioStats,
  formatMaskedPhoneNumber,
  formatRefreshTime,
  parseWidgetPageParameter,
  sortPlansByOrder,
  sortPlansByUrgency,
} from "../utils"

export interface WidgetRowItem {
  plan: SimPlan
  status: PlanComputedStatus
  maskedPhone: string
}

export interface WidgetRenderContext {
  plans: readonly SimPlan[]
  family: WidgetFamily | string
  displaySize: WidgetDisplaySize
  parameter: string
  widgetURL: string
  isTransparentSurface: boolean
  showProgressBars: boolean
  now: Date
}

function normalizeFamily(family: WidgetFamily | string): "small" | "medium" | "large" | "accessory" {
  if (family === "systemSmall") return "small"
  if (family === "systemLarge" || family === "systemExtraLarge") return "large"
  if (
    family === "accessoryRectangular" ||
    family === "accessoryCircular" ||
    family === "accessoryInline"
  ) {
    return "accessory"
  }
  return "medium"
}

function resolveSize(
  displaySize: WidgetDisplaySize,
  normalized: "small" | "medium" | "large" | "accessory"
): WidgetDisplaySize {
  if (displaySize && displaySize.width > 40 && displaySize.height > 40) {
    return displaySize
  }
  if (normalized === "small") return { width: 158, height: 158 }
  if (normalized === "large") return { width: 338, height: 354 }
  return { width: 338, height: 158 }
}

function StatusSummaryInline({
  stats,
  fontSize,
}: {
  stats: PortfolioStats
  fontSize: number
}) {
  if (stats.total === 0) return null

  if (stats.expired > 0) {
    return (
      <HStack spacing={3} alignment="center">
        <Text font={fontSize} foregroundStyle="tertiaryLabel">
          ·
        </Text>
        <Text
          font={fontSize}
          fontWeight="medium"
          monospacedDigit
          foregroundStyle={statusColorForTier("expired")}
          lineLimit={1}
        >
          {`${stats.expired} expired`}
        </Text>
      </HStack>
    )
  }

  if (stats.attention > 0) {
    return (
      <HStack spacing={3} alignment="center">
        <Text font={fontSize} foregroundStyle="tertiaryLabel">
          ·
        </Text>
        <Text
          font={fontSize}
          fontWeight="medium"
          monospacedDigit
          foregroundStyle={statusColorForTier("amber")}
          lineLimit={1}
        >
          {`${stats.attention} due soon`}
        </Text>
      </HStack>
    )
  }

  if (stats.active > 0) {
    return (
      <HStack spacing={3} alignment="center">
        <Text font={fontSize} foregroundStyle="tertiaryLabel">
          ·
        </Text>
        <Text
          font={fontSize}
          fontWeight="regular"
          monospacedDigit
          foregroundStyle="secondaryLabel"
          lineLimit={1}
        >
          {`${stats.active} active`}
        </Text>
      </HStack>
    )
  }

  return null
}

function EmptyInsetState({
  compact,
  cardRadius,
  isTransparentSurface,
}: {
  compact: boolean
  cardRadius: number
  isTransparentSurface: boolean
}) {
  const surface = isTransparentSurface
    ? WIDGET_THEME.cardSurfaceTranslucent
    : WIDGET_THEME.cardSurface

  return (
    <VStack
      alignment="center"
      spacing={compact ? 3 : 5}
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      padding={{ horizontal: 10, vertical: compact ? 8 : 12 }}
      background={{ style: surface, shape: roundedShape(cardRadius) }}
      overlay={
        <RoundedRectangle
          cornerRadius={cardRadius}
          style="continuous"
          fill="clear"
          stroke={{
            shapeStyle: WIDGET_THEME.cardBorder,
            strokeStyle: { lineWidth: 0.6 },
          }}
        />
      }
    >
      <Spacer minLength={0} />
      <Image
        systemName="simcard.2"
        font={compact ? 17 : 21}
        foregroundStyle="tertiaryLabel"
      />
      <Text
        font={compact ? 11 : 12.5}
        fontWeight="medium"
        foregroundStyle={WIDGET_THEME.textPrimary}
        lineLimit={1}
        minScaleFactor={0.85}
      >
        {compact ? "No SIM Plans" : "No SIM Cards Configured"}
      </Text>
      <Text
        font={compact ? 9.5 : 11}
        foregroundStyle="secondaryLabel"
        lineLimit={1}
        minScaleFactor={0.8}
      >
        {compact ? "Tap to add a SIM" : "Tap to open eSIM Manager and add a plan"}
      </Text>
      <Spacer minLength={0} />
    </VStack>
  )
}

function ValidityMiniBar({
  progress,
  tier,
  width,
  height = 3,
}: {
  progress: number | null
  tier: PlanComputedStatus["tier"]
  width: number
  height?: number
}) {
  const clamped = progress === null ? 0 : Math.max(0, Math.min(1, progress))
  const fillWidth = clamped > 0 ? Math.max(height, Math.round(width * clamped)) : 0

  return (
    <ZStack alignment="leading" frame={{ width, height, alignment: "leading" }}>
      <Capsule fill={WIDGET_THEME.progressTrack} frame={{ width, height }} />
      {fillWidth > 0 ? (
        <Capsule fill={statusColorForTier(tier)} frame={{ width: Math.min(width, fillWidth), height }} />
      ) : null}
    </ZStack>
  )
}

/**
 * Medium (4×2) Home Screen Widget — Primary Reference Target.
 * Displays 4 SIM cards simultaneously in a flat, aligned table inside a softly rounded inset card.
 */
function MediumWidgetLayout({
  rows,
  stats,
  currentPage,
  totalPages,
  size,
  widgetURL,
  isTransparentSurface,
  now,
}: {
  rows: readonly WidgetRowItem[]
  stats: PortfolioStats
  currentPage: number
  totalPages: number
  size: WidgetDisplaySize
  widgetURL: string
  isTransparentSurface: boolean
  now: Date
}) {
  const isCompactH = size.height < 150
  const hasFooterSpace = size.height >= 176
  const outerPadH = size.width < 310 ? 11 : 13
  const outerPadV = isCompactH ? 9 : 11
  const cardRadius = isCompactH ? 10 : 11
  const innerPadH = size.width < 310 ? 9 : 11

  const innerRowWidth = Math.max(228, size.width - outerPadH * 2 - innerPadH * 2)
  const flagColWidth = 18
  const carrierColWidth = Math.round(Math.min(112, Math.max(70, innerRowWidth * 0.315)))
  const statusColMinWidth = isCompactH ? 48 : 54

  const fillEvenly = rows.length >= 4
  const rowVerticalPad = isCompactH ? 3.5 : fillEvenly ? 4.5 : 6.5
  const surface = isTransparentSurface
    ? WIDGET_THEME.cardSurfaceTranslucent
    : WIDGET_THEME.cardSurface

  const tableChildren: VirtualNode[] = []
  rows.forEach((item, idx) => {
    tableChildren.push(
      <HStack
        key={item.plan.id}
        spacing={6}
        alignment="center"
        padding={{
          horizontal: innerPadH,
          vertical: rowVerticalPad,
        }}
        frame={{
          maxWidth: "infinity",
          maxHeight: fillEvenly ? "infinity" : undefined,
        }}
      >
        <Text
          font={isCompactH ? 12.5 : 13.5}
          lineLimit={1}
          frame={{ width: flagColWidth, alignment: "leading" }}
        >
          {item.plan.flag}
        </Text>

        <Text
          font={isCompactH ? 11.5 : 12.5}
          fontWeight="semibold"
          foregroundStyle={WIDGET_THEME.textPrimary}
          lineLimit={1}
          truncationMode="tail"
          minScaleFactor={0.85}
          frame={{ width: carrierColWidth, alignment: "leading" }}
        >
          {item.plan.name}
        </Text>

        <Text
          font={isCompactH ? 10.5 : 11.5}
          fontWeight="regular"
          monospacedDigit
          foregroundStyle="secondaryLabel"
          lineLimit={1}
          truncationMode="middle"
          minScaleFactor={0.8}
          frame={{ maxWidth: "infinity", alignment: "leading" }}
        >
          {item.maskedPhone}
        </Text>

        <Text
          font={isCompactH ? 11 : 11.5}
          fontWeight="medium"
          monospacedDigit
          foregroundStyle={statusColorForTier(item.status.tier)}
          lineLimit={1}
          minScaleFactor={0.85}
          layoutPriority={1}
          frame={{ minWidth: statusColMinWidth, alignment: "trailing" }}
        >
          {item.status.shortLabel}
        </Text>
      </HStack>
    )

    if (idx < rows.length - 1) {
      tableChildren.push(
        <HStack
          key={`${item.plan.id}_sep`}
          spacing={0}
          padding={{ leading: innerPadH + flagColWidth + 6, trailing: innerPadH }}
          frame={{ maxWidth: "infinity" }}
        >
          <Rectangle
            fill={WIDGET_THEME.rowDivider}
            frame={{ maxWidth: "infinity", height: 0.5 }}
          />
        </HStack>
      )
    }
  })

  return (
    <VStack
      alignment="leading"
      spacing={isCompactH ? 5 : 6}
      padding={{
        top: outerPadV,
        bottom: outerPadV,
        leading: outerPadH,
        trailing: outerPadH,
      }}
      frame={{ maxWidth: "infinity", maxHeight: "infinity", alignment: "topLeading" }}
      widgetBackground={WIDGET_THEME.canvasBackground}
      widgetURL={widgetURL}
    >
      {/* HEADER */}
      <HStack spacing={5} alignment="center" frame={{ maxWidth: "infinity" }}>
        <Image
          systemName="simcard.fill"
          font={isCompactH ? 11 : 12}
          fontWeight="semibold"
          foregroundStyle={WIDGET_THEME.headerSymbol}
        />
        <Text
          font={isCompactH ? 12.5 : 13}
          fontWeight="semibold"
          foregroundStyle={WIDGET_THEME.textPrimary}
          lineLimit={1}
          layoutPriority={1}
        >
          eSIM Manager
        </Text>
        <StatusSummaryInline stats={stats} fontSize={isCompactH ? 10 : 10.5} />
        <Spacer minLength={4} />
        {totalPages > 1 ? (
          <Text
            font={10}
            fontWeight="regular"
            monospacedDigit
            foregroundStyle="tertiaryLabel"
            lineLimit={1}
          >
            {`${currentPage}/${totalPages}`}
          </Text>
        ) : null}
        <Text
          font={isCompactH ? 10 : 10.5}
          fontWeight="medium"
          monospacedDigit
          foregroundStyle="secondaryLabel"
          padding={{ horizontal: 6, vertical: 1.5 }}
          background={{ style: WIDGET_THEME.pillFill, shape: "capsule" }}
          lineLimit={1}
          layoutPriority={1}
        >
          {`${stats.total} ${stats.total === 1 ? "SIM" : "SIMs"}`}
        </Text>
      </HStack>

      {/* CONTENT: Softly rounded inset table card */}
      {rows.length === 0 ? (
        <EmptyInsetState
          compact={isCompactH}
          cardRadius={cardRadius}
          isTransparentSurface={isTransparentSurface}
        />
      ) : (
        <VStack
          alignment="leading"
          spacing={0}
          frame={{
            maxWidth: "infinity",
            maxHeight: fillEvenly ? "infinity" : undefined,
            alignment: "topLeading",
          }}
          padding={{ vertical: isCompactH ? 1.5 : 2.5 }}
          background={{ style: surface, shape: roundedShape(cardRadius) }}
          clipShape={roundedShape(cardRadius)}
          overlay={
            <RoundedRectangle
              cornerRadius={cardRadius}
              style="continuous"
              fill="clear"
              stroke={{
                shapeStyle: WIDGET_THEME.cardBorder,
                strokeStyle: { lineWidth: 0.6 },
              }}
            />
          }
        >
          {tableChildren}
        </VStack>
      )}
      {rows.length > 0 && !fillEvenly ? <Spacer minLength={0} /> : null}

      {/* OPTIONAL FOOTER: Only included when vertical height comfortably permits */}
      {hasFooterSpace ? (
        <HStack spacing={4} alignment="center" frame={{ maxWidth: "infinity" }}>
          <Text font={9.5} foregroundStyle="tertiaryLabel" monospacedDigit lineLimit={1}>
            {`Updated ${formatRefreshTime(now)}`}
          </Text>
          <Spacer minLength={4} />
          <Text font={9.5} foregroundStyle="tertiaryLabel" lineLimit={1}>
            Refreshes daily
          </Text>
        </HStack>
      ) : null}
    </VStack>
  )
}

/**
 * Small (2×2) Home Screen Widget.
 * Shows the 2 most urgent SIM cards, prioritizing remaining days in a compact card layout.
 */
function SmallWidgetLayout({
  rows,
  totalCount,
  currentPage,
  totalPages,
  size,
  widgetURL,
  isTransparentSurface,
}: {
  rows: readonly WidgetRowItem[]
  totalCount: number
  currentPage: number
  totalPages: number
  size: WidgetDisplaySize
  widgetURL: string
  isTransparentSurface: boolean
}) {
  const isCompact = size.height < 150
  const outerPad = isCompact ? 10 : 11
  const cardRadius = isCompact ? 10 : 11
  const surface = isTransparentSurface
    ? WIDGET_THEME.cardSurfaceTranslucent
    : WIDGET_THEME.cardSurface

  const cardRows: VirtualNode[] = []
  rows.forEach((item, idx) => {
    const badgeLabel =
      item.status.kind === "active" ? item.status.compactLabel : item.status.shortLabel

    cardRows.push(
      <VStack
        key={item.plan.id}
        alignment="leading"
        spacing={isCompact ? 2 : 3}
        padding={{
          horizontal: isCompact ? 8 : 9,
          vertical: isCompact ? 5 : 6,
        }}
        frame={{
          maxWidth: "infinity",
          maxHeight: rows.length === 2 ? "infinity" : undefined,
          alignment: "leading",
        }}
      >
        <HStack spacing={4} alignment="center" frame={{ maxWidth: "infinity" }}>
          <Text font={isCompact ? 12 : 12.5} lineLimit={1}>
            {item.plan.flag}
          </Text>
          <Text
            font={isCompact ? 11 : 11.5}
            fontWeight="semibold"
            foregroundStyle={WIDGET_THEME.textPrimary}
            lineLimit={1}
            truncationMode="tail"
            minScaleFactor={0.82}
            frame={{ maxWidth: "infinity", alignment: "leading" }}
          >
            {item.plan.name}
          </Text>
          <Text
            font={isCompact ? 10 : 10.5}
            fontWeight="semibold"
            monospacedDigit
            foregroundStyle={statusColorForTier(item.status.tier)}
            padding={{ horizontal: 5, vertical: 1.2 }}
            background={{
              style: statusBadgeBgForTier(item.status.tier),
              shape: "capsule",
            }}
            lineLimit={1}
            layoutPriority={1}
          >
            {badgeLabel}
          </Text>
        </HStack>

        <HStack spacing={4} alignment="center" frame={{ maxWidth: "infinity" }}>
          <Text
            font={isCompact ? 9.5 : 10}
            fontWeight="regular"
            monospacedDigit
            foregroundStyle="secondaryLabel"
            lineLimit={1}
            truncationMode="middle"
            minScaleFactor={0.78}
            frame={{ maxWidth: "infinity", alignment: "leading" }}
          >
            {item.maskedPhone}
          </Text>
          {item.plan.autoRenew && item.status.kind !== "not_set" ? (
            <Image
              systemName="arrow.triangle.2.circlepath"
              font={8.5}
              foregroundStyle="tertiaryLabel"
            />
          ) : null}
        </HStack>
      </VStack>
    )

    if (idx < rows.length - 1) {
      cardRows.push(
        <HStack
          key={`${item.plan.id}_sep`}
          spacing={0}
          padding={{ horizontal: isCompact ? 8 : 9 }}
          frame={{ maxWidth: "infinity" }}
        >
          <Rectangle
            fill={WIDGET_THEME.rowDivider}
            frame={{ maxWidth: "infinity", height: 0.5 }}
          />
        </HStack>
      )
    }
  })

  return (
    <VStack
      alignment="leading"
      spacing={isCompact ? 4.5 : 5.5}
      padding={outerPad}
      frame={{ maxWidth: "infinity", maxHeight: "infinity", alignment: "topLeading" }}
      widgetBackground={WIDGET_THEME.canvasBackground}
      widgetURL={widgetURL}
    >
      {/* Compact Header */}
      <HStack spacing={4} alignment="center" frame={{ maxWidth: "infinity" }}>
        <Image
          systemName="simcard.fill"
          font={isCompact ? 10.5 : 11.5}
          fontWeight="semibold"
          foregroundStyle={WIDGET_THEME.headerSymbol}
        />
        <Text
          font={isCompact ? 12 : 12.5}
          fontWeight="semibold"
          foregroundStyle={WIDGET_THEME.textPrimary}
          lineLimit={1}
          layoutPriority={1}
        >
          eSIM
        </Text>
        <Spacer minLength={2} />
        {totalPages > 1 && currentPage > 1 ? (
          <Text font={9.5} monospacedDigit foregroundStyle="tertiaryLabel" lineLimit={1}>
            {`${currentPage}/${totalPages}`}
          </Text>
        ) : null}
        <Text
          font={10}
          fontWeight="medium"
          monospacedDigit
          foregroundStyle="secondaryLabel"
          padding={{ horizontal: 5.5, vertical: 1 }}
          background={{ style: WIDGET_THEME.pillFill, shape: "capsule" }}
          lineLimit={1}
        >
          {String(totalCount)}
        </Text>
      </HStack>

      {rows.length === 0 ? (
        <EmptyInsetState
          compact={true}
          cardRadius={cardRadius}
          isTransparentSurface={isTransparentSurface}
        />
      ) : (
        <VStack
          alignment="leading"
          spacing={0}
          frame={{ maxWidth: "infinity", maxHeight: "infinity", alignment: "topLeading" }}
          padding={{ vertical: 2 }}
          background={{ style: surface, shape: roundedShape(cardRadius) }}
          clipShape={roundedShape(cardRadius)}
          overlay={
            <RoundedRectangle
              cornerRadius={cardRadius}
              style="continuous"
              fill="clear"
              stroke={{
                shapeStyle: WIDGET_THEME.cardBorder,
                strokeStyle: { lineWidth: 0.6 },
              }}
            />
          }
        >
          {cardRows}
          {rows.length < 2 ? <Spacer minLength={0} /> : null}
        </VStack>
      )}
    </VStack>
  )
}

/**
 * Large (4×4) Home Screen Widget.
 * Displays up to 8 SIM cards with additional expiration details, optional validity progress bars,
 * user-defined ordering, pagination, and a subtle refresh footer.
 */
function LargeWidgetLayout({
  rows,
  stats,
  currentPage,
  totalPages,
  size,
  widgetURL,
  isTransparentSurface,
  showProgressBars,
  now,
}: {
  rows: readonly WidgetRowItem[]
  stats: PortfolioStats
  currentPage: number
  totalPages: number
  size: WidgetDisplaySize
  widgetURL: string
  isTransparentSurface: boolean
  showProgressBars: boolean
  now: Date
}) {
  const isCompactH = size.height < 335
  const outerPadH = size.width < 310 ? 12 : 13.5
  const outerPadV = isCompactH ? 9.5 : 11
  const cardRadius = 11.5
  const innerPadH = size.width < 310 ? 9.5 : 11

  const innerRowWidth = Math.max(228, size.width - outerPadH * 2 - innerPadH * 2)
  const flagColWidth = 18
  const carrierColWidth = Math.round(Math.min(112, Math.max(70, innerRowWidth * 0.315)))
  const barWidth = Math.round(Math.min(76, Math.max(48, innerRowWidth * 0.20)))

  const veryDense = rows.length >= 8 || (rows.length >= 7 && isCompactH)
  const dense = rows.length >= 6 || isCompactH
  const rowVerticalPad = veryDense ? 3.2 : dense ? 4.2 : 5.5
  const fillEvenly = rows.length >= 7

  const surface = isTransparentSurface
    ? WIDGET_THEME.cardSurfaceTranslucent
    : WIDGET_THEME.cardSurface

  const tableChildren: VirtualNode[] = []
  rows.forEach((item, idx) => {
    const subLabel =
      item.status.kind === "not_set"
        ? "Tap to configure validity schedule"
        : item.status.detailLabel
    tableChildren.push(
      <VStack
        key={item.plan.id}
        alignment="leading"
        spacing={veryDense ? 1 : 2}
        padding={{
          horizontal: innerPadH,
          vertical: rowVerticalPad,
        }}
        frame={{
          maxWidth: "infinity",
          maxHeight: fillEvenly ? "infinity" : undefined,
          alignment: "leading",
        }}
      >
        <HStack spacing={6} alignment="center" frame={{ maxWidth: "infinity" }}>
          <Text
            font={veryDense ? 12 : 13}
            lineLimit={1}
            frame={{ width: flagColWidth, alignment: "leading" }}
          >
            {item.plan.flag}
          </Text>

          <Text
            font={veryDense ? 11.5 : 12.5}
            fontWeight="semibold"
            foregroundStyle={WIDGET_THEME.textPrimary}
            lineLimit={1}
            truncationMode="tail"
            minScaleFactor={0.85}
            frame={{ width: carrierColWidth, alignment: "leading" }}
          >
            {item.plan.name}
          </Text>

          <Text
            font={veryDense ? 10.5 : 11.5}
            fontWeight="regular"
            monospacedDigit
            foregroundStyle="secondaryLabel"
            lineLimit={1}
            truncationMode="middle"
            minScaleFactor={0.8}
            frame={{ maxWidth: "infinity", alignment: "leading" }}
          >
            {item.maskedPhone}
          </Text>

          <Text
            font={veryDense ? 11 : 11.5}
            fontWeight="medium"
            monospacedDigit
            foregroundStyle={statusColorForTier(item.status.tier)}
            lineLimit={1}
            minScaleFactor={0.85}
            layoutPriority={1}
            frame={{ minWidth: 54, alignment: "trailing" }}
          >
            {item.status.shortLabel}
          </Text>
        </HStack>

        <HStack
          spacing={5}
          alignment="center"
          padding={{ leading: flagColWidth + 6 }}
          frame={{ maxWidth: "infinity" }}
        >
          {item.plan.autoRenew && item.status.kind !== "not_set" ? (
            <Image
              systemName="arrow.triangle.2.circlepath"
              font={8}
              foregroundStyle="tertiaryLabel"
            />
          ) : null}
          <Text
            font={veryDense ? 9 : 9.8}
            foregroundStyle="tertiaryLabel"
            monospacedDigit
            lineLimit={1}
          >
            {subLabel}
          </Text>
          <Spacer minLength={4} />
          {showProgressBars && item.status.remainingProgress !== null ? (
            <ValidityMiniBar
              progress={item.status.remainingProgress}
              tier={item.status.tier}
              width={barWidth}
              height={veryDense ? 2.5 : 3}
            />
          ) : null}
        </HStack>
      </VStack>
    )

    if (idx < rows.length - 1) {
      tableChildren.push(
        <HStack
          key={`${item.plan.id}_sep`}
          spacing={0}
          padding={{ leading: innerPadH + flagColWidth + 6, trailing: innerPadH }}
          frame={{ maxWidth: "infinity" }}
        >
          <Rectangle
            fill={WIDGET_THEME.rowDivider}
            frame={{ maxWidth: "infinity", height: 0.5 }}
          />
        </HStack>
      )
    }
  })

  return (
    <VStack
      alignment="leading"
      spacing={isCompactH ? 5 : 6}
      padding={{
        top: outerPadV,
        bottom: outerPadV,
        leading: outerPadH,
        trailing: outerPadH,
      }}
      frame={{ maxWidth: "infinity", maxHeight: "infinity", alignment: "topLeading" }}
      widgetBackground={WIDGET_THEME.canvasBackground}
      widgetURL={widgetURL}
    >
      {/* HEADER */}
      <HStack spacing={5} alignment="center" frame={{ maxWidth: "infinity" }}>
        <Image
          systemName="simcard.fill"
          font={12}
          fontWeight="semibold"
          foregroundStyle={WIDGET_THEME.headerSymbol}
        />
        <Text
          font={13}
          fontWeight="semibold"
          foregroundStyle={WIDGET_THEME.textPrimary}
          lineLimit={1}
          layoutPriority={1}
        >
          eSIM Manager
        </Text>
        <StatusSummaryInline stats={stats} fontSize={10.5} />
        <Spacer minLength={4} />
        {totalPages > 1 ? (
          <Text
            font={10}
            fontWeight="regular"
            monospacedDigit
            foregroundStyle="tertiaryLabel"
            lineLimit={1}
          >
            {`Page ${currentPage}/${totalPages}`}
          </Text>
        ) : null}
        <Text
          font={10.5}
          fontWeight="medium"
          monospacedDigit
          foregroundStyle="secondaryLabel"
          padding={{ horizontal: 6, vertical: 1.5 }}
          background={{ style: WIDGET_THEME.pillFill, shape: "capsule" }}
          lineLimit={1}
          layoutPriority={1}
        >
          {`${stats.total} ${stats.total === 1 ? "SIM" : "SIMs"}`}
        </Text>
      </HStack>

      {/* CONTENT: Up to 8 rows with expiration sub-detail & validity progress */}
      {rows.length === 0 ? (
        <EmptyInsetState
          compact={false}
          cardRadius={cardRadius}
          isTransparentSurface={isTransparentSurface}
        />
      ) : (
        <VStack
          alignment="leading"
          spacing={0}
          frame={{
            maxWidth: "infinity",
            maxHeight: fillEvenly ? "infinity" : undefined,
            alignment: "topLeading",
          }}
          padding={{ vertical: veryDense ? 2 : 3 }}
          background={{ style: surface, shape: roundedShape(cardRadius) }}
          clipShape={roundedShape(cardRadius)}
          overlay={
            <RoundedRectangle
              cornerRadius={cardRadius}
              style="continuous"
              fill="clear"
              stroke={{
                shapeStyle: WIDGET_THEME.cardBorder,
                strokeStyle: { lineWidth: 0.6 },
              }}
            />
          }
        >
          {tableChildren}
        </VStack>
      )}
      {rows.length > 0 && !fillEvenly ? <Spacer minLength={0} /> : null}

      {/* FOOTER */}
      <HStack spacing={4} alignment="center" frame={{ maxWidth: "infinity" }}>
        <Text font={9.5} foregroundStyle="tertiaryLabel" monospacedDigit lineLimit={1}>
          {`Updated ${formatRefreshTime(now)}`}
        </Text>
        <Spacer minLength={4} />
        <Text font={9.5} foregroundStyle="tertiaryLabel" lineLimit={1}>
          Projected cycle dates · Refreshes daily
        </Text>
      </HStack>
    </VStack>
  )
}

/**
 * Lock Screen accessory rectangular fallback so the widget never crashes if added there.
 */
function AccessoryWidgetLayout({
  rows,
  widgetURL,
}: {
  rows: readonly WidgetRowItem[]
  widgetURL: string
}) {
  const top = rows.slice(0, 2)
  return (
    <VStack
      alignment="leading"
      spacing={2}
      frame={{ maxWidth: "infinity", maxHeight: "infinity", alignment: "leading" }}
      widgetURL={widgetURL}
    >
      <HStack spacing={4} alignment="center">
        <Image systemName="simcard.fill" font={10} />
        <Text font={11} fontWeight="semibold" lineLimit={1}>
          eSIM Manager
        </Text>
      </HStack>
      {top.length === 0 ? (
        <Text font={10} foregroundStyle="secondaryLabel" lineLimit={1}>
          No SIM plans
        </Text>
      ) : (
        top.map((item) => (
          <HStack key={item.plan.id} spacing={4} frame={{ maxWidth: "infinity" }}>
            <Text font={10.5} lineLimit={1}>
              {`${item.plan.flag} ${item.plan.name}`}
            </Text>
            <Spacer minLength={2} />
            <Text
              font={10.5}
              fontWeight="medium"
              monospacedDigit
              lineLimit={1}
              layoutPriority={1}
            >
              {item.status.compactLabel}
            </Text>
          </HStack>
        ))
      )}
    </VStack>
  )
}

export function ESimWidgetRootView(ctx: WidgetRenderContext) {
  const kind = normalizeFamily(ctx.family)
  const size = resolveSize(ctx.displaySize, kind)
  const stats = computePortfolioStats(ctx.plans, ctx.now)

  if (kind === "small") {
    const urgentSorted = sortPlansByUrgency(ctx.plans, ctx.now)
    const perPage = 2
    const totalPages = Math.max(1, Math.ceil(urgentSorted.length / perPage))
    const currentPage = parseWidgetPageParameter(ctx.parameter, totalPages)
    const slice = urgentSorted.slice((currentPage - 1) * perPage, currentPage * perPage)
    const rows: WidgetRowItem[] = slice.map(({ plan, status }) => ({
      plan,
      status,
      maskedPhone: formatMaskedPhoneNumber(plan, "compact"),
    }))

    return (
      <SmallWidgetLayout
        rows={rows}
        totalCount={stats.total}
        currentPage={currentPage}
        totalPages={totalPages}
        size={size}
        widgetURL={ctx.widgetURL}
        isTransparentSurface={ctx.isTransparentSurface}
      />
    )
  }

  if (kind === "accessory") {
    const urgentSorted = sortPlansByUrgency(ctx.plans, ctx.now)
    const rows: WidgetRowItem[] = urgentSorted.slice(0, 2).map(({ plan, status }) => ({
      plan,
      status,
      maskedPhone: formatMaskedPhoneNumber(plan, "compact"),
    }))
    return <AccessoryWidgetLayout rows={rows} widgetURL={ctx.widgetURL} />
  }

  const ordered = sortPlansByOrder(ctx.plans)
  const perPage = kind === "large" ? 8 : 4
  const totalPages = Math.max(1, Math.ceil(ordered.length / perPage))
  const currentPage = parseWidgetPageParameter(ctx.parameter, totalPages)
  const pageItems = ordered.slice((currentPage - 1) * perPage, currentPage * perPage)

  const rows: WidgetRowItem[] = pageItems.map((plan) => ({
    plan,
    status: calculatePlanStatus(plan, ctx.now),
    maskedPhone: formatMaskedPhoneNumber(plan, "verbose"),
  }))

  if (kind === "large") {
    return (
      <LargeWidgetLayout
        rows={rows}
        stats={stats}
        currentPage={currentPage}
        totalPages={totalPages}
        size={size}
        widgetURL={ctx.widgetURL}
        isTransparentSurface={ctx.isTransparentSurface}
        showProgressBars={ctx.showProgressBars}
        now={ctx.now}
      />
    )
  }

  return (
    <MediumWidgetLayout
      rows={rows}
      stats={stats}
      currentPage={currentPage}
      totalPages={totalPages}
      size={size}
      widgetURL={ctx.widgetURL}
      isTransparentSurface={ctx.isTransparentSurface}
      now={ctx.now}
    />
  )
}
