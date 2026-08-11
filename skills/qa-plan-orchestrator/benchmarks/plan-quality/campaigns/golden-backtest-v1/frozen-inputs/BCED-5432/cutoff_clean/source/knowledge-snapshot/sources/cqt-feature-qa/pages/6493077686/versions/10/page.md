---

| | BCVE-8235 |
| --- | --- |
| Release | 26.08 |
| QA Owner | Peipei (Emma) Chen |
| SE Design / SE owner | — |

# QA Plan

- 📎 [26.08 BCVE-8805 Hide Extra Column for report in exporting.xmind](attachments/26.08 BCVE-8805 Hide Extra Column for report in exporting.xmind)
- P1 cases are covered by the Product team, P2/P3 cases are covered by QA team.

# QA Summary

## Code Changes

- **Problem:** There is no option to control the visibility of the "Metric" column during export in Library.
- **Core change:** A new export setting was introduced to show or hide the "Metric" column when exporting to Excel, Google Sheets, and CSV, configurable at both the application level and the runtime export dialog.
- Client (report editor / export dialog): Added a new "Metric" column visibility option (Automatic / Yes / No) to both the application-level configuration and the runtime export dialog, with the application-level setting loaded as the dialog default. Added report export options for Export to CSV in application.

## E2E: End to End & FUN: Functionality

**Pass.** Validated E2E workflows and functionality in Library web.

Key E2E workflow:

- Configure the Metric column visibility setting (Automatic / Yes / No) and the export options for export to csv at the application level.
- Open an export dialog (Excel, Google Sheets, or CSV) and verify the application-level setting is pre-loaded as the default value.
- Override the setting in the export dialog and confirm the runtime value takes effect during export.
- Verify that when no application-level setting is configured, the default runtime value is Yes (Metric column shown).
- Verify that when the runtime setting is Automatic, behavior falls back to the report definition level.
- Export to Excel, Google Sheets, and CSV and confirm the Metric column is shown or hidden as configured.

Defects Analysis: No defects found.

Detailed test cases: Please refer to the QA Plan section.

## CER: Platform Certification

**Pass.** Verified key workflow on Library web. Mobile Library / BI web platforms are not in scope for this feature.

## INT: Internationalization

**Pass.** New UI strings for the Metric column visibility setting options (Automatic / Yes / No) and the setting label were verified in Simplified Chinese.

## ACS: Accessibility / SEC: Security

**Pass.** New export dialog controls for the Metric column visibility setting were verified for keyboard navigation and screen reader compatibility.

## PER: Performance

**N/A.** No performance requirements are specified in the SE design for this feature.

## STA: Stability

**Pass.** Repeated export operations with varying Metric column visibility settings, including toggling between Automatic, Yes, and No values at both the application and runtime levels, were tested without observed instability.

## UPG: Upgrade and Compatibility

**Pass.** Existing export behavior is preserved; when no application-level setting is configured, the default runtime value is Yes (Metric column shown), maintaining backward compatibility with existing reports.

## AUTO: Automation

- Automation Coverage: Automation work for this feature will be tracked by BCVE-8808

## Scope / Known Limitations

- Mobile Library platforms are out of scope for this feature.