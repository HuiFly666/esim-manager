import type { Color, DynamicShapeStyle, Shape } from "scripting"
import type { SemanticStatusTier } from "./models"

export function roundedShape(cornerRadius: number): Shape {
  return {
    type: "rect",
    cornerRadius,
    style: "continuous",
  }
}

export const WIDGET_THEME = {
  /** Soft neutral outer widget canvas */
  canvasBackground: {
    light: "#F3F4F7" as Color,
    dark: "#1C1C1E" as Color,
  } satisfies DynamicShapeStyle,

  /** Elevated inset table card surface */
  cardSurface: {
    light: "#FFFFFF" as Color,
    dark: "#28282B" as Color,
  } satisfies DynamicShapeStyle,

  /** Translucent inset card when user enables Transparent / Blur widget mode */
  cardSurfaceTranslucent: {
    light: "rgba(255, 255, 255, 0.72)" as Color,
    dark: "rgba(40, 40, 44, 0.72)" as Color,
  } satisfies DynamicShapeStyle,

  /** Subtle hairline border around inset table container */
  cardBorder: {
    light: "rgba(60, 60, 67, 0.09)" as Color,
    dark: "rgba(255, 255, 255, 0.08)" as Color,
  } satisfies DynamicShapeStyle,

  /** Hairline separator between SIM rows */
  rowDivider: {
    light: "rgba(60, 60, 67, 0.10)" as Color,
    dark: "rgba(255, 255, 255, 0.08)" as Color,
  } satisfies DynamicShapeStyle,

  /** Subtle pill background for header statistics or small badges */
  pillFill: {
    light: "rgba(60, 60, 67, 0.07)" as Color,
    dark: "rgba(255, 255, 255, 0.09)" as Color,
  } satisfies DynamicShapeStyle,

  /** Progress bar track fill */
  progressTrack: {
    light: "rgba(60, 60, 67, 0.10)" as Color,
    dark: "rgba(255, 255, 255, 0.11)" as Color,
  } satisfies DynamicShapeStyle,

  /** Calm slate-blue accent for SIM header symbol */
  headerSymbol: {
    light: "#3B6694" as Color,
    dark: "#78A9DF" as Color,
  } satisfies DynamicShapeStyle,

  /** Primary text (near-black in light, soft white in dark) */
  textPrimary: {
    light: "#1C1C1E" as Color,
    dark: "#F2F2F7" as Color,
  } satisfies DynamicShapeStyle,
} as const

export const STATUS_COLORS: Record<SemanticStatusTier, DynamicShapeStyle | Color> = {
  /** > 30 days: calm muted sage green */
  abundant: {
    light: "#2F7653" as Color,
    dark: "#67B88D" as Color,
  },
  /** 8–30 days: restrained native green */
  healthy: {
    light: "#2C8254" as Color,
    dark: "#5DC48B" as Color,
  },
  /** 4–7 days: readable warm amber (WCAG AA on white & charcoal) */
  amber: {
    light: "#AD6800" as Color,
    dark: "#EEB34B" as Color,
  },
  /** 1–3 days: warm restrained orange */
  urgent: {
    light: "#C64F0A" as Color,
    dark: "#F48842" as Color,
  },
  /** Today: restrained crimson red */
  today: {
    light: "#C82829" as Color,
    dark: "#F26464" as Color,
  },
  /** Expired: restrained crimson red */
  expired: {
    light: "#C82829" as Color,
    dark: "#F26464" as Color,
  },
  /** Not Set / Future: secondary gray */
  notSet: "secondaryLabel",
}

export const STATUS_BADGE_BACKGROUNDS: Record<SemanticStatusTier, DynamicShapeStyle> = {
  abundant: {
    light: "rgba(47, 118, 83, 0.10)" as Color,
    dark: "rgba(103, 184, 141, 0.15)" as Color,
  },
  healthy: {
    light: "rgba(44, 130, 84, 0.11)" as Color,
    dark: "rgba(93, 196, 139, 0.16)" as Color,
  },
  amber: {
    light: "rgba(173, 104, 0, 0.12)" as Color,
    dark: "rgba(238, 179, 75, 0.17)" as Color,
  },
  urgent: {
    light: "rgba(198, 79, 10, 0.12)" as Color,
    dark: "rgba(244, 136, 66, 0.18)" as Color,
  },
  today: {
    light: "rgba(200, 40, 41, 0.12)" as Color,
    dark: "rgba(242, 100, 100, 0.18)" as Color,
  },
  expired: {
    light: "rgba(200, 40, 41, 0.12)" as Color,
    dark: "rgba(242, 100, 100, 0.18)" as Color,
  },
  notSet: {
    light: "rgba(120, 120, 128, 0.10)" as Color,
    dark: "rgba(142, 142, 147, 0.16)" as Color,
  },
}

export function statusColorForTier(tier: SemanticStatusTier): DynamicShapeStyle | Color {
  return STATUS_COLORS[tier]
}

export function statusBadgeBgForTier(tier: SemanticStatusTier): DynamicShapeStyle {
  return STATUS_BADGE_BACKGROUNDS[tier]
}
