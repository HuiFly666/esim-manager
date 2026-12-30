import { AppIntentManager, AppIntentProtocol, Widget } from "scripting"
import { saveWidgetPageForSlot } from "./storage"
import { decodeWidgetPageIntentPayload } from "./utils"

export const NavigateWidgetPageIntent = AppIntentManager.register({
  name: "NavigateESimWidgetPage",
  protocol: AppIntentProtocol.AppIntent,
  perform: async (payload: string) => {
    const decoded = decodeWidgetPageIntentPayload(payload)
    if (decoded) {
      saveWidgetPageForSlot(decoded.slotKey, decoded.page)
    }
    Widget.reloadAll()
  },
})
