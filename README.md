# eSIM Manager

A native iOS personal SIM and eSIM management application and Home Screen widget built for the **Scripting** app using TypeScript, TSX, SwiftUI-style components, and WidgetKit.

## Features

- **Native iOS Home Screen Widgets** (`systemMedium`, `systemSmall`, `systemLarge`, and Lock Screen accessory fallback):
  - **Medium (4×2)**: Displays up to 4 SIM cards per page in an aligned, strictly height-bounded inset rounded table with country flags, semibold carrier names, masked phone numbers, semantic countdowns, and per-row deep links.
  - **Small (2×2)**: Surfaces the 2 most urgent SIM cards with remaining-day pills, recurring indicators, and a one-tap page cycler when you have 3+ SIMs.
  - **Large (4×4)**: Dynamically fits 5–7 two-line SIM rows based on exact device height (preventing vertical overflow/clipping) with renewal/expiration dates, subtle validity progress bars, and a daily refresh footer.
  - **Interactive Home Screen Paging** (`app_intents.tsx`): Since iOS WidgetKit does not allow touch drag-scrolling inside widgets, `▲` / `▼` `AppIntent` controls appear automatically in the widget header whenever SIM items exceed one page—allowing you to flip pages right on the Home Screen without opening the app.
  - Automatic Light and Dark appearance adaptation, transparent/blur widget support, local-midnight timeline refresh, and optional multi-widget default page assignment via the widget `Parameter` field (`1`, `2`, etc.).
- **Native iOS Management Interface** (`index.tsx`):
  - Search (including full unmasked digits, prefix, carrier, country, and notes), status filtering (`All`, `Due Soon`, `Active`, `Not Set`), manual reordering, and one-tap **Sort Order by Urgency**.
  - Native `DatePicker`, country picker with automatic flag & calling prefix resolution, automatic prefix extraction when pasting `+` international numbers, unmasked full phone editing, `"Save & Add Another SIM"` for rapid multi-card entry, and one-tap copy of the complete international number without spaces.
  - Swipe actions and long-press context menus for Copy, Record Manual Renewal, Reset Start Day, Duplicate, Auto-Renew toggle, and Delete with confirmation.
  - JSON Export & validated JSON Import (Files, Share Sheet, Clipboard) with safe Merge or confirmed Replace modes.
- **Privacy & Reliability**:
  - 100% local persistent `Storage` with automatic non-destructive migration from `"esim.manager"` and `"esim.manager.plans.v2"`.
  - Zero external network requests, zero account balance storage, and zero static expiration dates—all cycle boundaries are computed dynamically without date drift.
  - Optional local expiration notifications (`30d`, `7d`, `3d`, `1d`, `Expiration day`, customizable) with masked numbers on the Lock Screen.

## Project Structure

```text
esim-manager/
├── script.json
├── index.tsx
├── widget.tsx
├── app_intents.tsx
├── models.ts
├── storage.ts
├── utils.ts
├── theme.ts
├── components/
│   ├── WidgetViews.tsx
│   ├── SimRowView.tsx
│   ├── SimEditorSheet.tsx
│   ├── ReminderSettingsSheet.tsx
│   └── ImportExportSheet.tsx
└── services/
    └── notifications.ts
```

## Installation in Scripting App

1. Create or open a script project named `eSIM Manager` in the iOS **Scripting** app.
2. Sync or copy all files from this repository into the script project directory.
3. Run `index.tsx` to configure your SIM cards, preview widgets, or import existing backups.
4. Add a **Scripting** widget to your Home Screen, tap **Edit Widget**, and select **eSIM Manager**.
