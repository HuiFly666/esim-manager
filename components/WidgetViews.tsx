import {
  Button,
  Capsule,
  HStack,
  Image,
  Link,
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
import { NavigateWidgetPageIntent } from "../app_intents"
import type { PlanComputedStatus, SimPlan } from "../models"
import {
  WIDGET_THEME,
  roundedShape,
  statusBadgeBgForTier,
  statusColorForTier,
} from "../theme"
import {
  type PortfolioStats,
  type WidgetLayoutMetrics,
  calculatePlanStatus,
  computePortfolioStats,
  computeWidgetLayoutMetrics,
  encodeWidgetPageIntentPayload,
  formatMaskedPhoneNumber,
  formatRefreshTime,
  normalizeWidgetFamily,
  resolveWidgetPagination,
  sortPlansByOrder,
  sortPlansByUrgency,
} from "../utils"

export interface WidgetRowItem {
  plan: SimPlan
  status: PlanComputedStatus
  maskedPhone: string
  deepLinkURL?: string
}

export interface WidgetRenderContext {
  plans: readonly SimPlan[]
  family: WidgetFamily | string
  displaySize: WidgetDisplaySize
  parameter: string
  widgetURL: string
  buildPlanURL?: (planId: string) => string
  widgetPages?: Readonly<Record<string, number>>
  isTransparentSurface: boolean
  showProgressBars: boolean
  now: Date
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

/**
 * Interactive ▲ / ▼ header pager for Medium and Large Home Screen widgets.
 * Uses `AppIntent` buttons with explicit translucent capsule hit targets so WidgetKit
 * handles taps reliably in place without launching the main app.
 */
function WidgetHeaderPager({
  currentPage,
  totalPages,
  prevPayload,
  nextPayload,
  compact,
}: {
  currentPage: number
  totalPages: number
  prevPayload: string
  nextPayload: string
  compact: boolean
}) {
  const btnW = compact ? 20 : 22
  const btnH = compact ? 16 : 18

  return (
    <HStack spacing={3} alignment="center">
      <Button intent={NavigateWidgetPageIntent(prevPayload)} buttonStyle="plain">
        <ZStack frame={{ width: btnW, height: btnH }}>
          <Capsule fill={WIDGET_THEME.pillFill} frame={{ width: btnW, height: btnH }} />
          <Image
            systemName="chevron.up"
            font={compact ? 8 : 8.5}
            fontWeight="bold"
            foregroundStyle={WIDGET_THEME.headerSymbol}
          />
        </ZStack>
      </Button>

      <Text
        font={compact ? 9.5 : 10}
        fontWeight="semibold"
        monospacedDigit
        foregroundStyle="secondaryLabel"
        lineLimit={1}
        layoutPriority={1}
      >
        {`${currentPage}/${totalPages}`}
      </Text>

      <Button intent={NavigateWidgetPageIntent(nextPayload)} buttonStyle="plain">
        <ZStack frame={{ width: btnW, height: btnH }}>
          <Capsule fill={WIDGET_THEME.pillFill} frame={{ width: btnW, height: btnH }} />
          <Image
            systemName="chevron.down"
            font={compact ? 8 : 8.5}
            fontWeight="bold"
            foregroundStyle={WIDGET_THEME.headerSymbol}
          />
        </ZStack>
      </Button>
    </HStack>
  )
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
        <Capsule
          fill={statusColorForTier(tier)}
          frame={{ width: Math.min(width, fillWidth), height }}
        />
      ) : null}
    </ZStack>
  )
}

/**
 * Medium (4×2) Home Screen Widget — Primary Reference Target.
 * Displays up to 4 SIM cards per page with strictly bounded row heights and interactive ▲ / ▼ paging.
 */
function MediumWidgetLayout({
  rows,
  stats,
  currentPage,
  totalPages,
  prevPayload,
  nextPayload,
  metrics,
  widgetURL,
  isTransparentSurface,
}: {
  rows: readonly WidgetRowItem[]
  stats: PortfolioStats
  currentPage: number
  totalPages: number
  prevPayload: string
  nextPayload: string
  metrics: WidgetLayoutMetrics
  widgetURL: string
  isTransparentSurface: boolean
}) {
  const {
    isCompactH,
    outerPadH,
    outerPadV,
    headerHeight,
    sectionGap,
    cardRadius,
    cardPadV,
    innerPadH,
    rowHeight,
    width,
  } = metrics

  const innerRowWidth = Math.max(220, width - outerPadH * 2 - innerPadH * 2)
  const flagColWidth = 18
  const carrierColWidth = Math.round(
    Math.min(108, Math.max(66, innerRowWidth * 0.305))
  )
  const statusColMinWidth = isCompactH ? 48 : 54
  const showInlineSummary = !(totalPages > 1 && width < 325)

  const surface = isTransparentSurface
    ? WIDGET_THEME.cardSurfaceTranslucent
    : WIDGET_THEME.cardSurface

  const tableChildren: VirtualNode[] = []
  rows.forEach((item, idx) => {
    const rowBody = (
      <HStack
        spacing={6}
        alignment="center"
        padding={{ horizontal: innerPadH }}
        frame={{
          maxWidth: "infinity",
          height: rowHeight,
          alignment: "leading",
        }}
      >
        <Text
          font={isCompactH ? 12 : 13}
          lineLimit={1}
          frame={{ width: flagColWidth, alignment: "leading" }}
        >
          {item.plan.flag}
        </Text>

        <Text
          font={isCompactH ? 11.5 : 12.2}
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
          font={isCompactH ? 10.5 : 11.2}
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
          font={isCompactH ? 10.8 : 11.4}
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

    tableChildren.push(
      item.deepLinkURL ? (
        <Link key={item.plan.id} url={item.deepLinkURL} buttonStyle="plain">
          {rowBody}
        </Link>
      ) : (
        <VStack key={item.plan.id} spacing={0} frame={{ maxWidth: "infinity" }}>
          {rowBody}
        </VStack>
      )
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
      spacing={sectionGap}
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
      <HStack
        spacing={5}
        alignment="center"
        frame={{ maxWidth: "infinity", height: headerHeight }}
      >
        <Image
          systemName="simcard.fill"
          font={isCompactH ? 11 : 12}
          fontWeight="semibold"
          foregroundStyle={WIDGET_THEME.headerSymbol}
        />
        <Text
          font={isCompactH ? 12.2 : 12.8}
          fontWeight="semibold"
          foregroundStyle={WIDGET_THEME.textPrimary}
          lineLimit={1}
          minScaleFactor={0.85}
          layoutPriority={1}
        >
          eSIM Manager
        </Text>
        {showInlineSummary ? (
          <StatusSummaryInline stats={stats} fontSize={isCompactH ? 10 : 10.5} />
        ) : null}
        <Spacer minLength={3} />
        {totalPages > 1 ? (
          <WidgetHeaderPager
            currentPage={currentPage}
            totalPages={totalPages}
            prevPayload={prevPayload}
            nextPayload={nextPayload}
            compact={isCompactH}
          />
        ) : null}
        <Text
          font={isCompactH ? 9.8 : 10.2}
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

      {/* CONTENT: Strictly height-bounded inset rounded table card */}
      {rows.length === 0 ? (
        <EmptyInsetState
          compact={isCompactH}
          cardRadius={cardRadius}
          isTransparentSurface={isTransparentSurface}
        />
      ) : (
        <>
          <VStack
            alignment="leading"
            spacing={0}
            frame={{ maxWidth: "infinity", alignment: "topLeading" }}
            padding={{ vertical: cardPadV }}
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
          <Spacer minLength={0} />
        </>
      )}
    </VStack>
  )
}

/**
 * Small (2×2) Home Screen Widget.
 * Shows 2 urgent SIM cards per page with an interactive cycle pill when `totalPages > 1`.
 */
function SmallWidgetLayout({
  rows,
  totalCount,
  currentPage,
  totalPages,
  nextPayload,
  metrics,
  widgetURL,
  isTransparentSurface,
}: {
  rows: readonly WidgetRowItem[]
  totalCount: number
  currentPage: number
  totalPages: number
  nextPayload: string
  metrics: WidgetLayoutMetrics
  widgetURL: string
  isTransparentSurface: boolean
}) {
  const {
    isCompactH: isCompact,
    outerPadH: outerPad,
    headerHeight,
    sectionGap,
    cardRadius,
    cardPadV,
    innerPadH,
    rowHeight,
  } = metrics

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
        padding={{ horizontal: innerPadH }}
        frame={{
          maxWidth: "infinity",
          height: rowHeight,
          alignment: "leading",
        }}
      >
        <HStack spacing={4} alignment="center" frame={{ maxWidth: "infinity" }}>
          <Text font={isCompact ? 11.8 : 12.5} lineLimit={1}>
            {item.plan.flag}
          </Text>
          <Text
            font={isCompact ? 10.8 : 11.5}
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
            font={isCompact ? 9.8 : 10.2}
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
            font={isCompact ? 9.4 : 10}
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
          padding={{ horizontal: innerPadH }}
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
      spacing={sectionGap}
      padding={outerPad}
      frame={{ maxWidth: "infinity", maxHeight: "infinity", alignment: "topLeading" }}
      widgetBackground={WIDGET_THEME.canvasBackground}
      widgetURL={widgetURL}
    >
      {/* Compact Header */}
      <HStack
        spacing={4}
        alignment="center"
        frame={{ maxWidth: "infinity", height: headerHeight }}
      >
        <Image
          systemName="simcard.fill"
          font={isCompact ? 10.5 : 11.5}
          fontWeight="semibold"
          foregroundStyle={WIDGET_THEME.headerSymbol}
        />
        <Text
          font={isCompact ? 11.8 : 12.4}
          fontWeight="semibold"
          foregroundStyle={WIDGET_THEME.textPrimary}
          lineLimit={1}
          layoutPriority={1}
        >
          eSIM
        </Text>
        <Spacer minLength={2} />
        {totalPages > 1 ? (
          <Button intent={NavigateWidgetPageIntent(nextPayload)} buttonStyle="plain">
            <HStack
              spacing={2.5}
              alignment="center"
              padding={{ horizontal: 6, vertical: 2 }}
              background={{ style: WIDGET_THEME.pillFill, shape: "capsule" }}
            >
              <Text
                font={9.5}
                fontWeight="semibold"
                monospacedDigit
                foregroundStyle="secondaryLabel"
                lineLimit={1}
              >
                {`${currentPage}/${totalPages}`}
              </Text>
              <Image
                systemName="chevron.down"
                font={7.5}
                fontWeight="bold"
                foregroundStyle={WIDGET_THEME.headerSymbol}
              />
            </HStack>
          </Button>
        ) : (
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
        )}
      </HStack>

      {rows.length === 0 ? (
        <EmptyInsetState
          compact={true}
          cardRadius={cardRadius}
          isTransparentSurface={isTransparentSurface}
        />
      ) : (
        <>
          <VStack
            alignment="leading"
            spacing={0}
            frame={{ maxWidth: "infinity", alignment: "topLeading" }}
            padding={{ vertical: cardPadV }}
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
          </VStack>
          <Spacer minLength={0} />
        </>
      )}
    </VStack>
  )
}

/**
 * Large (4×4) Home Screen Widget.
 * Dynamically budgets 5–7 two-line SIM rows based on device height so rows never clip,
 * with interactive ▲ / ▼ paging controls when total SIMs exceed one page.
 */
function LargeWidgetLayout({
  rows,
  stats,
  pageStartIndex,
  currentPage,
  totalPages,
  prevPayload,
  nextPayload,
  metrics,
  widgetURL,
  isTransparentSurface,
  showProgressBars,
  now,
}: {
  rows: readonly WidgetRowItem[]
  stats: PortfolioStats
  pageStartIndex: number
  currentPage: number
  totalPages: number
  prevPayload: string
  nextPayload: string
  metrics: WidgetLayoutMetrics
  widgetURL: string
  isTransparentSurface: boolean
  showProgressBars: boolean
  now: Date
}) {
  const {
    isCompactH,
    outerPadH,
    outerPadV,
    headerHeight,
    footerHeight,
    sectionGap,
    cardRadius,
    cardPadV,
    innerPadH,
    rowHeight,
    width,
  } = metrics

  const innerRowWidth = Math.max(220, width - outerPadH * 2 - innerPadH * 2)
  const flagColWidth = 18
  const carrierColWidth = Math.round(
    Math.min(110, Math.max(68, innerRowWidth * 0.305))
  )
  const barWidth = Math.round(Math.min(74, Math.max(46, innerRowWidth * 0.19)))
  const showInlineSummary = !(totalPages > 1 && width < 325)
  const tightRows = rowHeight < 44

  const surface = isTransparentSurface
    ? WIDGET_THEME.cardSurfaceTranslucent
    : WIDGET_THEME.cardSurface

  const tableChildren: VirtualNode[] = []
  rows.forEach((item, idx) => {
    const subLabel =
      item.status.kind === "not_set"
        ? "Tap to configure validity schedule"
        : item.status.detailLabel

    const rowBody = (
      <VStack
        alignment="leading"
        spacing={tightRows ? 1.5 : 2.5}
        padding={{ horizontal: innerPadH }}
        frame={{
          maxWidth: "infinity",
          height: rowHeight,
          alignment: "leading",
        }}
      >
        <HStack spacing={6} alignment="center" frame={{ maxWidth: "infinity" }}>
          <Text
            font={tightRows ? 12 : 12.8}
            lineLimit={1}
            frame={{ width: flagColWidth, alignment: "leading" }}
          >
            {item.plan.flag}
          </Text>

          <Text
            font={tightRows ? 11.5 : 12.2}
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
            font={tightRows ? 10.5 : 11.2}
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
            font={tightRows ? 10.8 : 11.4}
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
            font={tightRows ? 9.2 : 9.8}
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
              height={tightRows ? 2.5 : 3}
            />
          ) : null}
        </HStack>
      </VStack>
    )

    tableChildren.push(
      item.deepLinkURL ? (
        <Link key={item.plan.id} url={item.deepLinkURL} buttonStyle="plain">
          {rowBody}
        </Link>
      ) : (
        <VStack key={item.plan.id} spacing={0} frame={{ maxWidth: "infinity" }}>
          {rowBody}
        </VStack>
      )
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

  const rangeStart = rows.length > 0 ? pageStartIndex + 1 : 0
  const rangeEnd = pageStartIndex + rows.length
  const leftFooter =
    totalPages > 1 && rows.length > 0
      ? `Showing ${rangeStart}–${rangeEnd} of ${stats.total} · ${formatRefreshTime(now)}`
      : `Updated ${formatRefreshTime(now)}`
  const rightFooter =
    totalPages > 1 ? "Tap ▲/▼ to flip pages" : "Projected cycles · Daily refresh"

  return (
    <VStack
      alignment="leading"
      spacing={sectionGap}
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
      <HStack
        spacing={5}
        alignment="center"
        frame={{ maxWidth: "infinity", height: headerHeight }}
      >
        <Image
          systemName="simcard.fill"
          font={12}
          fontWeight="semibold"
          foregroundStyle={WIDGET_THEME.headerSymbol}
        />
        <Text
          font={12.8}
          fontWeight="semibold"
          foregroundStyle={WIDGET_THEME.textPrimary}
          lineLimit={1}
          minScaleFactor={0.85}
          layoutPriority={1}
        >
          eSIM Manager
        </Text>
        {showInlineSummary ? (
          <StatusSummaryInline stats={stats} fontSize={10.5} />
        ) : null}
        <Spacer minLength={3} />
        {totalPages > 1 ? (
          <WidgetHeaderPager
            currentPage={currentPage}
            totalPages={totalPages}
            prevPayload={prevPayload}
            nextPayload={nextPayload}
            compact={isCompactH}
          />
        ) : null}
        <Text
          font={10.2}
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

      {/* CONTENT: Height-bounded two-line SIM rows */}
      {rows.length === 0 ? (
        <EmptyInsetState
          compact={false}
          cardRadius={cardRadius}
          isTransparentSurface={isTransparentSurface}
        />
      ) : (
        <>
          <VStack
            alignment="leading"
            spacing={0}
            frame={{ maxWidth: "infinity", alignment: "topLeading" }}
            padding={{ vertical: cardPadV }}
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
          <Spacer minLength={0} />
        </>
      )}

      {/* FOOTER */}
      <HStack
        spacing={4}
        alignment="center"
        frame={{ maxWidth: "infinity", height: footerHeight }}
      >
        <Text font={9.5} foregroundStyle="tertiaryLabel" monospacedDigit lineLimit={1}>
          {leftFooter}
        </Text>
        <Spacer minLength={4} />
        <Text font={9.5} foregroundStyle="tertiaryLabel" lineLimit={1}>
          {rightFooter}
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
  const kind = normalizeWidgetFamily(ctx.family)
  const stats = computePortfolioStats(ctx.plans, ctx.now)

  if (kind === "accessory") {
    const urgentSorted = sortPlansByUrgency(ctx.plans, ctx.now)
    const rows: WidgetRowItem[] = urgentSorted.slice(0, 2).map(({ plan, status }) => ({
      plan,
      status,
      maskedPhone: formatMaskedPhoneNumber(plan, "compact"),
    }))
    return <AccessoryWidgetLayout rows={rows} widgetURL={ctx.widgetURL} />
  }

  const metrics = computeWidgetLayoutMetrics(kind, ctx.displaySize)

  if (kind === "small") {
    const urgentSorted = sortPlansByUrgency(ctx.plans, ctx.now)
    const totalPages = Math.max(1, Math.ceil(urgentSorted.length / metrics.perPage))
    const pagination = resolveWidgetPagination(
      ctx.parameter,
      "small",
      totalPages,
      ctx.widgetPages
    )
    const startIdx = (pagination.currentPage - 1) * metrics.perPage
    const slice = urgentSorted.slice(startIdx, startIdx + metrics.perPage)
    const rows: WidgetRowItem[] = slice.map(({ plan, status }) => ({
      plan,
      status,
      maskedPhone: formatMaskedPhoneNumber(plan, "compact"),
    }))

    return (
      <SmallWidgetLayout
        rows={rows}
        totalCount={stats.total}
        currentPage={pagination.currentPage}
        totalPages={totalPages}
        nextPayload={encodeWidgetPageIntentPayload(
          pagination.slotKey,
          pagination.nextPage
        )}
        metrics={metrics}
        widgetURL={ctx.widgetURL}
        isTransparentSurface={ctx.isTransparentSurface}
      />
    )
  }

  const ordered = sortPlansByOrder(ctx.plans)
  const totalPages = Math.max(1, Math.ceil(ordered.length / metrics.perPage))
  const pagination = resolveWidgetPagination(
    ctx.parameter,
    kind,
    totalPages,
    ctx.widgetPages
  )
  const pageStartIndex = (pagination.currentPage - 1) * metrics.perPage
  const pageItems = ordered.slice(pageStartIndex, pageStartIndex + metrics.perPage)

  const prevPayload = encodeWidgetPageIntentPayload(
    pagination.slotKey,
    pagination.prevPage
  )
  const nextPayload = encodeWidgetPageIntentPayload(
    pagination.slotKey,
    pagination.nextPage
  )

  const rows: WidgetRowItem[] = pageItems.map((plan) => ({
    plan,
    status: calculatePlanStatus(plan, ctx.now),
    maskedPhone: formatMaskedPhoneNumber(plan, "verbose"),
    deepLinkURL: ctx.buildPlanURL ? ctx.buildPlanURL(plan.id) : undefined,
  }))

  if (kind === "large") {
    return (
      <LargeWidgetLayout
        rows={rows}
        stats={stats}
        pageStartIndex={pageStartIndex}
        currentPage={pagination.currentPage}
        totalPages={totalPages}
        prevPayload={prevPayload}
        nextPayload={nextPayload}
        metrics={metrics}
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
      currentPage={pagination.currentPage}
      totalPages={totalPages}
      prevPayload={prevPayload}
      nextPayload={nextPayload}
      metrics={metrics}
      widgetURL={ctx.widgetURL}
      isTransparentSurface={ctx.isTransparentSurface}
    />
  )
}
