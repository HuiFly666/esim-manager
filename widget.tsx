import { Script, Widget } from "scripting"
import { ESimWidgetRootView } from "./components/WidgetViews"
import { loadPlans, loadSettings } from "./storage"
import { nextLocalMidnight } from "./utils"

const now = new Date()
const plans = loadPlans({ persistMigration: false })
const settings = loadSettings()

const isTransparentSurface = Boolean(
  Widget.isTransparentMode || Widget.isBlurMode || Widget.isTransparentBackground
)

const widgetURL = Script.createRunURLScheme(Script.name)
const midnightReload = nextLocalMidnight(now)

Widget.present(
  <ESimWidgetRootView
    plans={plans}
    family={Widget.family}
    displaySize={Widget.displaySize}
    parameter={Widget.parameter}
    widgetURL={widgetURL}
    isTransparentSurface={isTransparentSurface}
    showProgressBars={settings.showProgressBars}
    now={now}
  />,
  {
    policy: "after",
    date: midnightReload,
  }
)

Script.exit()
