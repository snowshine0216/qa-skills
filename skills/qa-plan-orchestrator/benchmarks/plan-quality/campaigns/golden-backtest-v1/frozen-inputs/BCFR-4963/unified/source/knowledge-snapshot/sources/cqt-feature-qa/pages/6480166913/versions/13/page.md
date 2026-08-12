| | BCVE-5671 |
| --- | --- |
| Release | 26.08 |
| QA Owner | Peipei (Emma) Chen |
| SE Design / SE owner | — Junjuan Qian |
| UX Design | Figma — Google Sheets Export / Subscribe |

# QA Plan

- 📎 [26.08 QA plan for BCVE-5671 GoogleDriveFolder_Final.xmind](attachments/26.08 QA plan for BCVE-5671 GoogleDriveFolder_Final.xmind)
- P1 cases are covered by the Product team, P2/P3 cases are covered by QA team.

# QA Summary

## Code Changes

- **Problem:** Users had no way to choose a destination Google Drive folder when exporting Library reports or dashboards to Google Sheets; exports always went to a server-hardcoded root folder.
- **Core change:** Introduced a folder-selection UI and supporting backend infrastructure so users can export to a configurable or on-demand Google Drive folder of their choice.
- Client (Web Client): Added GoogleSheetsFolderSelect and sub-components (DefaultFolderDetails, SelectFolderDetails, MyDriveRootDetails, FolderPathDisplay, InlineErrorBanner, ActionButton) providing dropdown-based folder selection with Google Picker integration and responsive breadcrumb display.
- Server / iServer: Added per-user default folder persistence and Google Drive API integration to resolve full folder paths from folder IDs.
- REST API: Added GET /api/exports/googleSheets/defaultFolder and PUT /api/exports/googleSheets/defaultFolder endpoints to fetch and store the authenticated user's default export folder.

## E2E: End to End & FUN: Functionality

**Pass.** Validated E2E workflows and functionality in Library web.

Key E2E workflow:

- Setup IAM in workstation for google export with valid API key.
- From Library, open the export dialog for a report or dashboard in Library, open the export dialog for export to google sheet, authenticate a Google account
- Select the "Default folder" option and verify the export lands in the administrator-configured server default folder.
- Select "My Drive (root)" and verify the export goes to the root of the user's My Drive.
- Select "Select folder", open Google Picker, choose a specific folder, and verify the export lands in that folder.
- Click "View default" while Default folder is active and verify the breadcrumb path is displayed correctly.
- Use "Set as default" from the SelectFolderDetails or MyDriveRootDetails view and verify the selection persists after re-login.
- Cancel the Google Picker mid-flow and verify no folder change occurs and the previous selection is retained.
- Verify InlineErrorBanner appears on network errors during folder resolution.

Defects Analysis:

- A total of 15 defects were reported. P1/P2 defects have been planned in 26.08 or deferred after close review.
- Detailed test cases: Please refer to the QA Plan section.

## CER: Platform Certification

**Pass.** Verified key workflow on Library server. On iOS library and Android library, no option for user to select destination folder, but will use the default one saved by this user. BI Web and workstation are explicitly out of scope for this feature.

## INT: Internationalization

**Pass.** New UI strings for dropdown option labels (Default folder, Select folder, My Drive (root folder)), action button labels (Browse, Set as default, View default), folder breadcrumb display, and InlineErrorBanner messages were verified in a none-english locale(Simplified Chinese).

## ACS: Accessibility

**Pass**. Verified the keyboard navigation and voice over for destination options on export dialog and the new Google Picker.

## SEC: Security

**Pass.** Verified that a warning message has been added to the dialog for configuring the API key on Workstation, clarifying that the Google Cloud project should be configured with the Internal user type. This is consistent with Google's restricted-scope policy and the team's decision to avoid a security assessment requirement.

## PER: Performance

**N/A.** No performance requirements are specified in the SE design for this feature.

## STA: Stability

**Pass.** Verified repeated folder selection and export cycles, cancellation and re-open of the Google Picker, and toggle between all three folder options without UI inconsistencies or errors.

## UPG: Upgrade and Compatibility

**Pass.** Confirmed backward compatibility — existing exports using the server default (root) folder continue to function unchanged under the new Default folder option, and previously stored default folder preferences are preserved after upgrade.

## AUTO: Automation

- Automation Coverage: Automation work for this feature will be tracked by BCVE-7228 & BCVE-7227

## Scope / Known Limitations

- The "Select folder" (Google Picker) option requires the Google Cloud project to be configured with Internal user type;
- On iOS library and Android library, no option for user to select destination folder, but will use the default one saved by this user. BI Web and workstation are explicitly out of scope for this feature.