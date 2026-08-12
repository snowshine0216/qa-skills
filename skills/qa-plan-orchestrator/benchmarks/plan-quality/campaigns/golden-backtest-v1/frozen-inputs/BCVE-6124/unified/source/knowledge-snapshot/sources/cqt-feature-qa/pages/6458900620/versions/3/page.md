| Field | Details |
| --- | --- |
| **Feature** | BCED-1804 Provide consistent experience when users switch between dashboard consumption and editor in Library |
| **QA Owner** | Xuejie Zhang |
| **Design Doc** | |
| **UX Design** | |

# 🖊️ QA Plan

Server QA Plan https://microstrategy.atlassian.net/wiki/spaces/CQT/pages/6458900620/BCED-1804+Provide+consistent+experience+when+users+switch+between+dashboard+consumption+and+editor+in+Library#%F0%9F%96%8A%EF%B8%8F-QA-Plan

FrontEnd QA Plan

📎 [Frontend_Seamless Switch Between Dashboard Consumption and Editor QA Plan.xmind](attachments/Frontend_Seamless Switch Between Dashboard Consumption and Editor QA Plan.xmind)

E2E QA Plan

📎 [E2E_Feature QA Plan — BCED-1804.xmind](attachments/E2E_Feature QA Plan — BCED-1804.xmind)

---

## Test Cases

End-to-end test cases cover the primary authoring and consumption journeys for the feature:

- **Seamless Edit (Consumption to Authoring)**: Validates that when switching from Library consumption to the editor, all states (Filter Selections, Sort Order, Prompt Answers, TOC state) are preserved without data re-execution.
- **Save and View (Authoring to Consumption)**: Validates that after saving changes in the editor, returning to consumption mode reuses the existing dossier instance and maintains the user's session state.
- **Regression & Edge Cases**: Includes validation for multi-page dashboards, global legend controls, and behavior when the dashboard is still loading or in "Pause Mode."

## QA Summary

**Test Status**: Pass.

This feature has been validated against the intended user journeys and expected rendering behavior. The enhancement meets release quality expectations for supported scenarios, significantly improving performance and experience consistency during mode switching.

All 19 defects identified during QA are resolved. No P0/Critical or blocking issues remain for 26.08 delivery.

**Open Defects**: No open defects. All 19 defects identified in this QA cycle are in Done/Resolved status as of 2026-07-29.

**Defect Status Summary**

| Status | P0 / Critical | P1 / High | P2 / Medium | P3 / Low | Total |
| --- | --- | --- | --- | --- | --- |
| Open | 0 | 0 | 0 | 0 | 0 |
| Resolved | 2 | 12 | 0 | 5 | 19 |
| Total | 2 | 12 | 0 | 5 | 19 |

### E2E Testing & Functionality

**Status: Pass**
Key user flows validated include:

- **Full Seamless Round-trip**: Applying filters in consumption, switching to authoring via "Seamless Edit," making layout changes, and returning via "Save and View" with all states preserved.
- **Prompt Handling**: Verified that mandatory attribute prompts are carried over and prompt dialogs are suppressed during seamless transitions.
- **Error Handling**: Validated that the system gracefully falls back to standard loading if the server returns errors (e.g., 400/500) or if authentication fails during the switch.

### Internationalization

**Status: Pass**

- **UI Labels**: Context menu items ("Edit Without Data" and "Seamless Edit") are correctly localized in supported languages (Japanese, French, German, etc.).
- **Data Formatting**: Locale-specific number and date formatting (e.g., comma as decimal separator in German) is preserved across mode transitions.

### Performance

**Status: Pass**

- **Transition Speed**: "Seamless Edit" significantly reduces rendering time by reusing the existing data instance. In high-volume data scenarios (e.g., a dashboard with a 10k-element searchbox filter and a 30k-element bar chart), the rendering time was reduced from **~6.8s (Normal Edit)** to **<2s (Seamless Edit)**.
- **Resilience**: The feature gracefully handles high-latency or degraded network connections without crashing or corrupting the dashboard state.

### Upgrade & Compatibility

**Status: Pass**

- **Version Upgrade**: Feature is fully available and functional after upgrading environments to release 26.08.
- **Browser Support**: Verified consistent behavior across Chrome, Firefox, Edge, and Safari.

### Stability

NA

### Security

NA

### Accessibility

**Status: Pass**

- **Keyboard Navigation**: The context menu is fully operable via Tab, Enter, Space, and Arrow keys.
- **Screen Readers**: Menu items are correctly announced by screen readers without duplicate focus traps.

### Automation Status

- **Status**: Automation in progress.
- Component-level and end-to-end automation scripts are being integrated into the existing Library automation framework to ensure long-term regression coverage.

### Scope & Known Limitations

- **Supported Objects**: Only **Dossiers/Dashboards** are supported. Other objects (RSD, AI, etc.) will maintain their original switching behavior.
- **Platform Scope**: Feature is currently limited to **Library Web**. Workstation and Mobile app clients are out of scope for this release.
- **Browser Navigation**: Seamless switching logic is **not applied** to browser back/forward actions, as these trigger standard URL redirect logic.
- **Loading State**: Seamless switch cannot be applied if the **parallel rendering process** is still ongoing and the full page data is not yet ready.
- **Entry Point Requirement**: The transition from authoring back to consumption is only seamless if the editor was originally opened via the **"Seamless Edit"** entry point.
- **Unsaved Changes**: If a user makes changes in authoring mode but **closes without saving**, the system will fall back to the standard loading path when returning to consumption.
- **Pause Mode**: Seamless switching is disabled if the authoring page is in **Pause Mode**.