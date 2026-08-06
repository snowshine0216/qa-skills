# Figma UX Evidence — BCIN-8194

Source route: approved hash-bound local snapshots. No Figma session or browser was opened for this capture.

## Frame Inventory

| filename | sha256 | observations |
| --- | --- | --- |
| Screenshot 2026-07-17 at 10.02.26.png | c8ea559d14a255f1f4ff2a19e7fbb159578cb9336424f3c2734ef197b6e5a355 | Desktop subscription dialog with type menu open; Email, File, FTP, and NEW Snapshot are visible. [PNG: Screenshot 2026-07-17 at 10.02.26.png] |
| Screenshot 2026-07-17 at 10.02.30.png | e8dcf9a6ebbd202ec0b4ce6ab49b813a19db5b2cf4aeea29ab11a3e1506fbdcd | Desktop Snapshot form with Email Notification enabled; subject, schedule, recipients' time zones, and note controls are visible. [PNG: Screenshot 2026-07-17 at 10.02.30.png] |
| Screenshot 2026-07-17 at 10.02.34.png | 70e994abe03233d395b5283f607ff29252fab87aa861043eb2579d8757a39808 | Desktop Snapshot form with Email Notification disabled; delivery subject and note fields are absent while schedule remains visible. [PNG: Screenshot 2026-07-17 at 10.02.34.png] |
| Screenshot 2026-07-17 at 10.02.42.png | 92b520d9087fab9ba6ac8214c2a6ed9955c2a529037f0603dd154831ba3c1fe1 | Desktop Subscriptions table includes Type, Schedule, and Next Delivery columns; a Snapshot row is labeled NEW and shows row actions at the right. [PNG: Screenshot 2026-07-17 at 10.02.42.png] |
| Screenshot 2026-07-17 at 10.02.45.png | 0ef257e02f1d47b4c4ef5dbc5651aa2909f0964fe78944c95d19a6b0bdb6c0fb | Desktop type menu for a Snapshot subscription exposes Email and Snapshot choices. [PNG: Screenshot 2026-07-17 at 10.02.45.png] |
| Screenshot 2026-07-17 at 10.02.49.png | 7951a70f21d0d869cd8e2d95a4f3e3c70fd90e58590ba9ac038809ab89fe169a | Desktop filter panel exposes Type options including NEW Snapshot, plus Select All, Clear All, Apply, and Clear All Filters controls. [PNG: Screenshot 2026-07-17 at 10.02.49.png] |
| Screenshot 2026-07-17 at 10.02.58.png | 8ec946b9612713a02418eb6ab4690c309f4be77b96f3b54c02de57c913092d65 | iOS Create Subscription comparison: Snapshot format, All the Time schedule, recipient, preview, Email Notification toggle, and optional message are visible; left notification toggle is on and right is off. [PNG: Screenshot 2026-07-17 at 10.02.58.png] |
| Screenshot 2026-07-17 at 10.03.02.png | 1f1a6ebaae504ba3980d02cbe41ff9e55c4c457107834b49c38b72bbd8ebb4a4 | iOS subscriptions list and details: Snapshot is marked NEW; details provide Run Now, Edit, and Unsubscribe actions. [PNG: Screenshot 2026-07-17 at 10.03.02.png] |
| Screenshot 2026-07-17 at 10.03.10.png | 74684e823fd76f617ec90065b0d8670a5a2abb31af64563bc75a2e46d29a04d1 | iOS flow shows filter entry from the list, a Sort & Filter sheet, and a Type selection list containing NEW Snapshot plus other types. [PNG: Screenshot 2026-07-17 at 10.03.10.png] |
| Screenshot 2026-07-17 at 10.03.16.png | fa8736cfbb74ed479f94005d60cef43a3f2cebd3e6ee9e127e44bf6437bf5472 | Android Create Subscription comparison: Snapshot format, bookmark, schedule, recipient, preview, Email Notification, note, and Subscribe controls are visible; the note position is explicitly marked UPDATE POSITION. [PNG: Screenshot 2026-07-17 at 10.03.16.png] |
| Screenshot 2026-07-17 at 10.03.20.png | 28f65785e2ad98bd52cf5e40e7b0b2937bff91c9af2487361f9e280196ba164b | Android flow shows list, details, and Sort & Filter; details label Snapshot as NEW and expose Run Now, Edit, and Unsubscribe. [PNG: Screenshot 2026-07-17 at 10.03.20.png] |
| Screenshot 2026-07-17 at 10.03.24.png | 7669c2d834558b81991a840b5ff1799f35e253dfb591d74b7257a833dff15d2f | Android Sort & Filter Type list contains checkbox choices including NEW Snapshot, Select All, and Clear All. [PNG: Screenshot 2026-07-17 at 10.03.24.png] |

## Visible UX Flows and States

- A desktop user can choose Snapshot from the subscription Type control, then configure content, recipient, delivery, schedule, and optional email-notification settings before using Subscribe. [PNG: Screenshot 2026-07-17 at 10.02.26.png] [PNG: Screenshot 2026-07-17 at 10.02.30.png]
- Email Notification visibly controls conditional delivery fields: its enabled state shows Email Subject and Note, while its disabled state does not show those fields. [PNG: Screenshot 2026-07-17 at 10.02.30.png] [PNG: Screenshot 2026-07-17 at 10.02.34.png]
- The subscription collections visibly identify Snapshot with both a Snapshot type label and a NEW badge on desktop, iOS, and Android. [PNG: Screenshot 2026-07-17 at 10.02.42.png] [PNG: Screenshot 2026-07-17 at 10.03.02.png] [PNG: Screenshot 2026-07-17 at 10.03.20.png]
- iOS and Android creation screens present the same visible Snapshot configuration concepts—bookmark, format, schedule, recipient delivery, preview, notification, note, and completion—using native mobile rows, toggles, and a primary completion control. [PNG: Screenshot 2026-07-17 at 10.02.58.png] [PNG: Screenshot 2026-07-17 at 10.03.16.png]
- The mobile details views visibly expose Run Now, Edit, and Unsubscribe; filtering supports a Type drill-in where Snapshot is selectable alongside other subscription types. [PNG: Screenshot 2026-07-17 at 10.03.02.png] [PNG: Screenshot 2026-07-17 at 10.03.10.png] [PNG: Screenshot 2026-07-17 at 10.03.20.png] [PNG: Screenshot 2026-07-17 at 10.03.24.png]

## Localization and Presentation Notes

- The captured desktop and mobile labels are English, except that the mobile lists visibly include existing subscription names with Chinese date/time text. No locale-selection control or localized translation behavior is visible. [PNG: Screenshot 2026-07-17 at 10.02.42.png] [PNG: Screenshot 2026-07-17 at 10.03.02.png]

## Trigger Gestures

| ui_element | actual_gesture | misleading_shorthand | source_pngs |
| --- | --- | --- | --- |
| Desktop Type control | Click/tap the Type dropdown to open type choices. | “Select type” | Screenshot 2026-07-17 at 10.02.26.png; Screenshot 2026-07-17 at 10.02.45.png |
| Desktop Email Notification | Toggle switch to reveal or hide the visible Email Subject and Note controls. | “Enable email” | Screenshot 2026-07-17 at 10.02.30.png; Screenshot 2026-07-17 at 10.02.34.png |
| Mobile subscription row | Tap a subscription row to open Subscription Details. | “Open subscription” | Screenshot 2026-07-17 at 10.03.02.png; Screenshot 2026-07-17 at 10.03.20.png |
| Mobile filter control | Tap the funnel/filter icon to open Sort & Filter, then tap Type to see type choices. | “Filter by type” | Screenshot 2026-07-17 at 10.03.10.png; Screenshot 2026-07-17 at 10.03.20.png; Screenshot 2026-07-17 at 10.03.24.png |
