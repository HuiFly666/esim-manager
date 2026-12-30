import { Script, Widget } from "scripting"
import { ESimWidgetRootView } from "./components/WidgetViews"
import { loadPlans, loadSettings, loadWidgetPageMap } from "./storage"
import { nextLocalMidnight } from "./utils"

const now = new Date()
const plans = loadPlans({ persistMigration: false })
const settings = loadSettings()
const widgetPages = loadWidgetPageMap()

const isTransparentSurface = Boolean(
  Widget.isTransparentMode || Widget.isBlurMode || Widget.isTransparentBackground
)

const widgetURL =
  plans.length === 0
    ? Script.createRunURLScheme(Script.name, { action: "add" })
    : Script.createRunURLScheme(Script.name)
const buildPlanURL = (planId: string) =>
  Script.createRunURLScheme(Script.name, { planId })
const midnightReload = nextLocalMidnight(now)

Widget.present(
  <ESimWidgetRootView
    plans={plans}
    family={Widget.family}
    displaySize={Widget.displaySize}
    parameter={Widget.parameter}
    widgetURL={widgetURL}
    buildPlanURL={buildPlanURL}
    widgetPages={widgetPages}
    isTransparentSurface={isTransparentSurface}
    showProgressBars={settings.showProgressBars}
    now={now}
  />,
  {
    policy: "after",
    date: midnightReload,
  }
)
