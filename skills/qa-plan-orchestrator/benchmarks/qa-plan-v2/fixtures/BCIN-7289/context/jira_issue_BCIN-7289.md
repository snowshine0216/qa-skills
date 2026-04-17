# Jira Issue: BCIN-7289

## Metadata

| Field | Value |
|-------|-------|
| Key | BCIN-7289 |
| Type | Feature |
| Status | In Progress |
| Summary | Replace Library Report Editor in Workstation with the one from Library for streamlined report authoring |
| Assignee | Wei (Irene) Jiang |
| Reporter | Wei (Irene) Jiang |
| Priority | High |
| Fix Versions | None |
| Components | Library_and_Dashboards |
| Labels | InternalUXReviewed_PendoEmbeddingReviewed, Library_and_Dashboards |
| Created | Thu, 05 Feb 26 |
| Due | Thu, 26 Mar 26 |
| URL | https://strategyagile.atlassian.net/browse/BCIN-7289 |

## Description

Currently there are a lot of overhead on the workstation report editor when working on Report features. Any new prompt enhancements require separate effort to support in Workstation, as its prompt is of very old code tech and totally different from the Library prompt.

To improve dev efficiency, the feature embeds the Library report editor into the Workstation report authoring, similar to how dashboard works now (F43445).

## Child Issues (All 33)

| Key | Summary | Status | Assignee | QA Relevance |
|-----|---------|--------|----------|-------------|
| BCIN-7806 | `newEmbeddingReportWithApplication` will display for a short time when creating report | Done | Bin (Jason) Xu | Regression: new report creation flash/flicker |
| BCIN-7804 | [New report editor][Share] Items under 'Share' menu disabled in new created report | Done | Bin (Jason) Xu | Share menu items availability after new report creation |
| BCIN-7803 | Do not check version for create report by cube when connecting to older server | Done | Bin (Jason) Xu | Version-gated behavior for cube report creation on older servers |
| BCIN-7799 | Workstation \| Report Editor: Create report using Airline Dataset cube, add attribute, click 'Resume Data Retrieval' — loading indicator loops | To Do | Wei (Irene) Jiang | Resume Data Retrieval flow; loading state management |
| BCIN-7733 | Double click to edit report in workstation by new report editor will show empty native top menu | Done | Bin (Jason) Xu | Double-click edit report flow; native top menu state |
| BCIN-7730 | When create report by template with prompt using pause mode, it will not prompt user | Done | Bin (Jason) Xu | Template + prompt + pause mode combo; prompt dialog invocation |
| BCIN-7727 | Report Builder — Fails to load elements in prompt after double clicking on folder | Done | Xue Yin | Prompt element loading for folder double-click navigations |
| BCIN-7724 | It throws 400 error when replacing report | Done | Kai Wang | Replace report operation error handling |
| BCIN-7722 | i18n: New Intelligent Cube Report / Blank Report / Report Builder in title not correctly translated | To Do | Haocan Xu | i18n localization for new window titles |
| BCIN-7721 | i18n: New Intelligent Cube Report — attributes and metrics in Object Browser not translated (Chinese) | To Do | Haocan Xu | i18n for Object Browser content in Chinese locale |
| BCIN-7720 | i18n: Confirm/Cancel button not translated in converting to intelligent cube/datamart confirmation window | Done | Xue Yin | i18n for confirmation dialog buttons |
| BCIN-7719 | New Intelligent Cube Report — window title should be `New Intelligent Cube Report`; should update after saving | Done | Xue Yin | Window title accuracy for create and post-save states |
| BCIN-7709 | Click X button multiple times will open multiple confirm-to-close popups | To Do | Kai Wang | X button debounce / duplicate dialog prevention |
| BCIN-7708 | Confirm-to-close report editor popup not shown when prompt editor is open | Done | Bin (Jason) Xu | Close confirmation when prompt editor is active |
| BCIN-7707 | After save as report with prompt, then choose discard current answer, prompt answers still kept | Done | Bin (Jason) Xu | Prompt answer discard after save-as with prompt |
| BCIN-7698 | After dismiss error for cannot remove attribute due to view filter, it keeps loading forever | Done | Kai Wang | Error recovery for attribute removal in view filter |
| BCIN-7695 | Tooltip of copy SQL button does not show in workstation new report editor and Library Web | Done | Bin (Jason) Xu | Copy SQL tooltip visibility |
| BCIN-7693 | When session out in new report editor, shows unknown error; dismissing shows loading forever | Done | Bin (Jason) Xu | Session expiry error handling and recovery in new editor |
| BCIN-7691 | After create report by choosing data retrieval mode and save to folder, click X still prompts confirm to save | Done | Bin (Jason) Xu | Save-then-close flow; unsaved change detection accuracy |
| BCIN-7688 | Set as template checkbox disabled when saving newly created report on Workstation | Done | Bin (Jason) Xu | Template checkbox availability on first save |
| BCIN-7687 | When save as newly created subset report, throws error 'instance does not belong to this report/cube' | Done | Bin (Jason) Xu | Subset report save-as error regression |
| BCIN-7685 | Cannot pass prompt answer in Workstation new report editor | Done | Haocan Xu | Prompt answer submission in new editor |
| BCIN-7680 | After linking to target report, the target report is not in running mode | Done | Bin (Jason) Xu | Link drill; target report run mode after linking |
| BCIN-7677 | When saving report with prompt as do-not-prompt, report still prompts | Done | Bin (Jason) Xu | Prompt suppression via 'do not prompt' save setting |
| BCIN-7675 | Performance: creating blank report in 26.04 takes 80% longer than 26.03 (9s vs 5s, Platform Analytics) | Done | Xue Yin | Performance regression for blank report creation |
| BCIN-7674 | Window title is "newReportWithApplication" when create blank report from workstation new report editor | Done | Bin (Jason) Xu | Window title localization for blank report creation |
| BCIN-7673 | Workstation \| Report Editor: `\n` shows up when converting report into Intelligent Cube/Datamart | Done | Xue Yin | Convert-to-cube/datamart confirmation dialog content rendering |
| BCIN-7704 | Workstation \| Report Editor: View menu and Format menu in native toolbar should be removed | Done | Xue Yin | View/Format menu removal from native toolbar in embedding editor |
| BCIN-7669 | When create report and trying to save by overriding existing report, throws `Cannot read properties of null (reading saveAs)` | Done | Bin (Jason) Xu | Override-existing-report save error |
| BCIN-7668 | Two loading icons when create/edit report | Done | Bin (Jason) Xu | Loading indicator deduplication |
| BCIN-7667 | When create report by template, save directly saves to the report rather than create new one | Done | Bin (Jason) Xu | Save behavior for template-based new report |
| BCIN-7625 | Stop DevOps Observers on Report Workstation Plugin (post-code-freeze) | To Do | Zhou Wang | Out-of-scope for active QA; deployment/CI concern |
| BCIN-7618 | Delivery Work | To Do | Kai Wang | i18n product strings PR (mstr-kiai/productstrings#15176); merged to next |
| BCIN-7603 | Enhancements in Workstation | Done | Michal Kowalik | Workstation preference for new editor; fallback to next registered editor if first fails |

## Comments

**Yingchun Mei • Mon, 09 Mar 26**:
> @Jin (Sasha) Liu I think Lumin already have some design works here. Please continually work on this. cc @Wei (Irene) Jiang
