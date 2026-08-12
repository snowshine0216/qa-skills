The UI compatibility app setting https://developer.apple.com/documentation/bundleresources/information-property-list/uidesignrequirescompatibility will be ignored when building targets for iOS 27+. All apps **MUST** follow the Liquid Glass design from then on. For MSTR Library iOS and MSTR Mobile iOS, this means any screen or workflow that uses UIKit-native controls may be visually or behaviorally impacted even when product code has not functionally changed.

# Objective

Ensure MSTR Library iOS and MSTR Mobile iOS (including SDK) remain **functionally unblocked** and **visually acceptable** under iOS Liquid Glass UI behavior, with special focus on screens and flows involving native system controls.

# Success Criteria

- No critical user journey is blocked by native-control rendering, layout, tap handling, navigation, or presentation changes.
- No major visual regression that makes core UI unreadable, misleading, overlapped, clipped, or inconsistent with expected platform behavior.
- Existing regression automation passes at expected baseline after necessary legitimate UI-baseline updates.
- Newly discovered high-risk native-control surfaces are added into recurring regression review.

# Test Strategy

The validation approach combines **existing regression automation**, **screenshot-based UI review**, and **risk-based exploratory testing**.

| Track | Purpose | Primary Method | Exit Expectation |
| --- | --- | --- | --- |
| Regression automation review | Broadly sweep existing product workflows to detect broken functionality caused by system UI changes | Run existing iOS Library/Mobile regression suites and review failures by workflow pattern | Core journeys continue to work |
| Visual compatibility review | Detect Liquid Glass specific visual issues not caught by assertions | Screenshot comparison plus manual image review on selected screens | UI remains readable, aligned, and aesthetically acceptable |
| Risk-based exploration | Find unknown affected scope where automation has limited reach | Manual exploration of native-control-heavy screens and transient UI | No severe uncovered issues in high-risk surfaces |
| Baseline adaptation | Separate expected OS-driven visual changes from real regressions | Review and update UI baselines only after functional confirmation | Stable, trustworthy automation signal |

# Scope Focus

Because affected scope cannot be fully enumerated in advance, coverage will be organized by **UI pattern** instead of only by feature module.

- **Navigation surfaces:** navigation bars, tab bars, toolbars, search entry, back/cancel/done actions
- **Presentation surfaces:** alerts, action sheets, popovers, sheets, fullscreen modals, share panels
- **Input controls:** text fields, search bars, switches, segmented controls, pickers, date/time pickers
- **List/container controls:** table views, collection views, grouped lists, sidebars, context menus
- **Embedded system behaviors:** keyboard appearance, safe-area changes, scroll-edge effects, translucent overlays
- **Theming/readability:** text contrast, icon visibility, background blur interference, dark/light mode

# Execution Plan

1. **Run existing regression-level automation** for both MSTR Library iOS and MSTR Mobile iOS on the target iOS version.
2. **Cluster failures by symptom**: functional break, locator drift, timing issue, expected OS visual delta, or real UX regression.
3. **Perform screenshot review** for native-control-heavy cases, especially where assertion coverage is weak.
4. **Execute focused exploratory testing** on high-risk workflows not fully covered by automation.
5. **Update baselines carefully** only after confirming behavior is acceptable and not masking regressions.
6. **Backfill new coverage** for newly discovered affected surfaces into existing automation or review checklist.

# Key Test Heuristics

- Do not treat all visual diffs as bugs; first classify whether the change is **OS-expected**, **acceptable adaptation**, or **real product regression**.
- For each affected screen, validate both **usability** and **aesthetics**.
- Prioritize **transient UI** because alerts, sheets, search, keyboards, and action menus are often most affected by system changes.
- Give extra attention to **safe-area**, **floating/translucent bars**, and **contrast/readability** issues introduced by Liquid Glass.

# Pass/Fail Guidelines

f6f7b34ed8a0 8dd30407c788 DECIDED **Pass:** UI looks different but remains clear, aligned, tappable, and consistent with platform expectations; workflows are not blocked. a7ec76f5194c DECIDED **Fail:** Any issue causing hidden actions, clipped content, unreadable text, incorrect tap target, blocked navigation, broken modal dismissal, or confusing system-like visual behavior that harms usability. f8dcbea1fe47 DECIDED **Needs review:** Minor OS-driven appearance differences that may require design/product sign-off before baseline update.
- **Pass:** UI looks different but remains clear, aligned, tappable, and consistent with platform expectations; workflows are not blocked.
- **Fail:** Any issue causing hidden actions, clipped content, unreadable text, incorrect tap target, blocked navigation, broken modal dismissal, or confusing system-like visual behavior that harms usability.
- **Needs review:** Minor OS-driven appearance differences that may require design/product sign-off before baseline update.

# Top Risks and Mitigations

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Affected scope is not fully known | Blind spots remain after normal feature-based testing | Use pattern-based coverage and exploratory sweep of native-control-heavy screens |
| Automation misses visual quality issues | Function passes but UI becomes ugly or misleading | Add screenshot review and targeted manual visual checks |
| Too many false positives from screenshot diff | Review cost rises and real issues may be buried | Review by symptom cluster and update baselines only after triage |
| OS beta/GA behavior changes during cycle | Results become unstable across builds | Track by OS build and revalidate critical journeys on each major beta/RC change |
| SDK/custom app variations behave differently | OOTB pass does not guarantee customer build pass | Selectively cover representative SDK scenarios with native settings/customization impact |

## 📊 QA Summary

### 1. Feature Overview

The UI compatibility app setting https://developer.apple.com/documentation/bundleresources/information-property-list/uidesignrequirescompatibility will be ignored when building targets for iOS 27+. All apps **MUST** follow the Liquid Glass design from then on. For MSTR Library iOS and MSTR Mobile iOS, this means any screen or workflow that uses UIKit-native controls may be visually or behaviorally impacted even when product code has not functionally changed.

### 4. Overall QA Status

- **Test Status:** Pass — 7 of 158 defects remain open, all Low priority. No High/Critical open defects remain, indicating the feature is functionally stable and all significant issues have been resolved.
- **Total Defects:** 157 logged against the feature (parent = BCDA-1142); 150 resolved/closed, 7 still open.
- **Resolved Rate:** 150/157 (95%).

| | P0/Critical | P1/High | P2/Low | P3/Lowest | Total |
| --- | --- | --- | --- | --- | --- |
| **Open** | 0 | 0 | 7 | 0 | **8** |
| **Resolved** | 0 | 46 | 77 | 27 | **150** |
| **Total** | 0 | 46 | 85 | 27 | **158** |

## Open Defects

7 defects remain open (all To Do, all Low priority). All are Liquid Glass visual polish items; none are blockers of a critical user journey.

| Key | Priority | Release |
| --- | --- | --- |
| | Low | 26.08 |
| | Low | 26.08 |
| | Low | 26.08 |
| | Low | 26.09 |
| | Low | 26.09 |
| | Low | 26.09 |
| | Low | 26.09 |

### 5. Defect Status Summary

| **Status** | **P0 / Critical** | **P1 / High** | **P2 / Low** | **P3 / Lowest** | **Total** |
| --- | --- | --- | --- | --- | --- |
| Open | 0 | 0 | 8 | 0 | **8** |
| Resolved | 0 | 46 | 76 | 28 | **150** |
| **Total** | **0** | **46** | **84** | **28** | **160** |

**Note:** Priority mapping — High defects are treated as P1; Low defects as P3. No P0/Critical defects were identified in this batch. No P2/Medium defects were identified in this batch.

### 6. Test Coverage

- **Regression Automation Review:** Existing iOS Library/Mobile regression suites were run on the target iOS version and failures clustered by symptom (functional break, locator drift, timing, expected OS visual delta, real UX regression) to confirm core journeys stay functional.
- **Visual Compatibility Review:** Screenshot comparison plus manual image review on selected native-control-heavy screens to detect Liquid Glass-specific visual issues not caught by assertions; UI must remain readable, aligned, and aesthetically acceptable.
- **Risk-based Exploration:** Manual exploration of native-control-heavy screens and transient UI (alerts, sheets, search, keyboards, action menus) to find unknown affected scope beyond automation reach.
- **Baseline Adaptation:** UI baselines updated only after confirming behavior is acceptable, to separate expected OS-driven visual changes from real regressions.
- **Scope by UI Pattern:** Coverage organized by navigation surfaces, presentation surfaces, input controls, list/container controls, embedded system behaviors (keyboard, safe-area, scroll-edge, translucent overlays), and theming/readability (contrast, icon visibility, blur interference, dark/light mode).

### 7. Performance

NA

### 8. Security / Compliance

- **Compliance mandate:** Verified that MSTR Library iOS and MSTR Mobile iOS follow the iOS 27+ Liquid Glass design after the `UIDesignRequiresCompatibility` setting is ignored for iOS 27+ builds, per Apple's compatibility requirement.
- **What was validated:** Native-control rendering, layout, tap handling, navigation, and presentation changes were reviewed to ensure no critical user journey is blocked by system UI changes.
- [PENDING — No dedicated security/permissions attack-surface test scenarios are documented in the QA plan; security testing was limited to UI compatibility of system controls.]

### 9. Regression Testing

- **Regression automation:** Existing iOS Library/Mobile regression suites were executed as the primary regression signal; failures triaged by symptom cluster before any baseline update.
- **Baseline updates:** UI baselines adapted only after functional confirmation that differences were OS-expected or acceptable adaptations, not real regressions.

### 11. Scope Clarify / Known Limitations

- **Liquid Glass may introduce expected, visible UI changes in system-controlled areas.** After adopting Liquid Glass classes, some UIKit/native controls are rendered more directly by iOS. Customers may notice that certain styles no longer follow the previous custom app settings. For example, navigation bar buttons may change from the app-configured color to the system-selected color because the navigation bar background becomes transparent and iOS sets the button font color automatically. This is an expected platform behavior change rather than a functional regression. **Related items:** BCDA-10622
![image-20260724-061543.png](attachments/image-20260724-061543.png)
- **Minor interaction differences may happen in panels, popovers, and menus.** Customers may occasionally need an extra tap, or notice a panel/menu dismissing differently than before, especially during fast switching or when multiple overlays are present. **Related items:** BCDA-10539, BCDA-10506, BCDA-10684, BCDA-10292, BCDA-10286
- **Some screens may show visual overlap, spacing, or layout differences.** This can appear around navigation bars, banners, iPad windowed mode, landscape export preview, home-screen indicators, oversized controls, wrapped options, or slightly misaligned icons/buttons. These are visible issues but do not block core workflows. **Related items:** BCDA-10689, BCDA-10788, BCDA-10712, BCDA-10549, BCDA-10553, BCDA-10345, BCDA-10746, BCDA-10562, BCDA-10565, BCDA-10356, BCDA-10350, BCDA-10242, BCDA-10516
- **Some transient rendering or accessibility polish issues remain.** Customers may briefly see screen flashes, dark rendering after background/resume, missing divider lines, shifted PDF toolbar/search styling, missing notification dot, or VoiceOver focus shape mismatch. Most cases recover by continuing the workflow or reopening the affected panel. **Related items:** BCDA-10730, BCDA-10291, BCDA-10615, BCDA-10547, BCDA-10590, BCDA-10276, BCDA-10552

# References

- Apple Developer Documentation: UIDesignRequiresCompatibility
- Apple Newsroom: Apple introduces a delightful and elegant new software design