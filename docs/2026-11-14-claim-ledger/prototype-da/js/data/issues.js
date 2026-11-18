// Generated 2026-11-18 from the live ledger (scratch copy) and output/ folders. Prototype data only.
export const issues = [
 {
  "id": "BCIN-10482/20261107-1002/I-01",
  "run": "BCIN-10482 · 20261107-1002",
  "issue": "I-01",
  "feature": "BCIN-10482",
  "title": "[Moderation API] Deleting a discussion leaves its members' notifications behind",
  "kind": "confirmed",
  "severity": "High",
  "cases": "TC-01, TC-05",
  "jiraKey": null,
  "keySource": null,
  "verdict": null,
  "candidates": [
   {
    "key": "BCIN-10662",
    "score": 0.83,
    "summary": "[Collaboration][Moderation API] Deleting a discussion leaves its members' notifications in the collaboration database",
    "escape": "ai-found"
   }
  ],
  "ref": "qa-test-run/BCIN-10482/runs/20261107-1002/findings/issues/I-01.md"
 },
 {
  "id": "BCIN-10482/20261107-1002/I-02",
  "run": "BCIN-10482 · 20261107-1002",
  "issue": "I-02",
  "feature": "BCIN-10482",
  "title": "[Moderation API] Listing comments returns an empty 200 when the collaboration database is down",
  "kind": "confirmed",
  "severity": "High",
  "cases": "TC-16",
  "jiraKey": null,
  "keySource": null,
  "verdict": null,
  "candidates": [
   {
    "key": "BCIN-10663",
    "score": 0.75,
    "summary": "[Collaboration][Moderation API] GET comments returns 200 with an empty list when the collaboration database is unavailable",
    "escape": "ai-found"
   },
   {
    "key": "BCIN-10776",
    "score": 0.38,
    "summary": "[Collaboration][Moderation API] Bulk topic DELETE (?filter=empty) returns 500 Read timed out at ~995 topics, deletes nothing, and transiently blocks topic listing",
    "escape": "ai-found"
   }
  ],
  "ref": "qa-test-run/BCIN-10482/runs/20261107-1002/findings/issues/I-02.md"
 },
 {
  "id": "BCIN-10482/20261107-1002/I-03",
  "run": "BCIN-10482 · 20261107-1002",
  "issue": "I-03",
  "feature": "BCIN-10482",
  "title": "[Moderation API] Two simultaneous deletes of one discussion both succeed and send two emails",
  "kind": "intermittent",
  "severity": "Medium",
  "cases": "TC-17",
  "jiraKey": null,
  "keySource": null,
  "verdict": null,
  "candidates": [
   {
    "key": "BCIN-10665",
    "score": 0.78,
    "summary": "[Collaboration][Moderation API] Two concurrent deletes of the same discussion can both succeed and send duplicate moderation emails (intermittent)",
    "escape": "ai-found"
   }
  ],
  "ref": "qa-test-run/BCIN-10482/runs/20261107-1002/findings/issues/I-03.md"
 },
 {
  "id": "BCIN-10482/20261107-1002/I-04",
  "run": "BCIN-10482 · 20261107-1002",
  "issue": "I-04",
  "feature": "BCIN-10482",
  "title": "[Moderation API] A discussion with no messages matches every \"last modified before\" cutoff",
  "kind": "confirmed",
  "severity": "Medium",
  "cases": "TC-03",
  "jiraKey": null,
  "keySource": null,
  "verdict": null,
  "candidates": [
   {
    "key": "BCIN-10664",
    "score": 0.38,
    "summary": "[Collaboration][Moderation API] Discussions without messages match every discussionLastModifiedBefore cutoff (dateModified is 0)",
    "escape": "ai-found"
   }
  ],
  "ref": "qa-test-run/BCIN-10482/runs/20261107-1002/findings/issues/I-04.md"
 },
 {
  "id": "BCIN-10482/20261107-1002/I-05",
  "run": "BCIN-10482 · 20261107-1002",
  "issue": "I-05",
  "feature": "BCIN-10482",
  "title": "[Moderation API] Delete calls return 204 with no body instead of the documented 200 delete summary",
  "kind": "confirmed",
  "severity": "Medium",
  "cases": "TC-01, TC-04, TC-05",
  "jiraKey": null,
  "keySource": null,
  "verdict": null,
  "candidates": [],
  "ref": "qa-test-run/BCIN-10482/runs/20261107-1002/findings/issues/I-05.md"
 },
 {
  "id": "BCIN-10482/20261107-1002/I-06",
  "run": "BCIN-10482 · 20261107-1002",
  "issue": "I-06",
  "feature": "BCIN-10482",
  "title": "[Moderation API] Topic list records use different field names than the design",
  "kind": "confirmed",
  "severity": "Low",
  "cases": "TC-03",
  "jiraKey": null,
  "keySource": null,
  "verdict": null,
  "candidates": [],
  "ref": "qa-test-run/BCIN-10482/runs/20261107-1002/findings/issues/I-06.md"
 },
 {
  "id": "BCIN-10482/20261107-1002/I-07",
  "run": "BCIN-10482 · 20261107-1002",
  "issue": "I-07",
  "feature": "BCIN-10482",
  "title": "[Moderation email] An unknown applicationId is accepted and the email links to a non-existent application",
  "kind": "suspected",
  "severity": "Low",
  "cases": "TC-06",
  "jiraKey": null,
  "keySource": null,
  "verdict": null,
  "candidates": [
   {
    "key": "BCIN-10666",
    "score": 1,
    "summary": "[Collaboration][Moderation email] Unknown applicationId is accepted and the email links to a non-existent application",
    "escape": "ai-found"
   }
  ],
  "ref": "qa-test-run/BCIN-10482/runs/20261107-1002/findings/issues/I-07.md"
 },
 {
  "id": "BCIN-10482/20261107-1002/I-08",
  "run": "BCIN-10482 · 20261107-1002",
  "issue": "I-08",
  "feature": "BCIN-10482",
  "title": "[Moderation API] A long moderation note returns an HTML error page instead of a JSON error",
  "kind": "suspected",
  "severity": "Low",
  "cases": "TC-14",
  "jiraKey": null,
  "keySource": null,
  "verdict": null,
  "candidates": [
   {
    "key": "BCIN-10667",
    "score": 1,
    "summary": "[Collaboration][Moderation API] A long moderation note returns the Tomcat HTML 400 page instead of a JSON error",
    "escape": "ai-found"
   }
  ],
  "ref": "qa-test-run/BCIN-10482/runs/20261107-1002/findings/issues/I-08.md"
 },
 {
  "id": "BCIN-10482/20261107-1002/I-09",
  "run": "BCIN-10482 · 20261107-1002",
  "issue": "I-09",
  "feature": "BCIN-10482",
  "title": "[Swagger] The moderation operations are documented only as a generic passthrough with no parameters",
  "kind": "suspected",
  "severity": "Low",
  "cases": "TC-15",
  "jiraKey": null,
  "keySource": null,
  "verdict": null,
  "candidates": [],
  "ref": "qa-test-run/BCIN-10482/runs/20261107-1002/findings/issues/I-09.md"
 },
 {
  "id": "BCIN-10482/20261107-1002/I-10",
  "run": "BCIN-10482 · 20261107-1002",
  "issue": "I-10",
  "feature": "BCIN-10482",
  "title": "[Moderation API] Deleting a dashboard's public comment topic is refused with 403 and is not documented",
  "kind": "suspected",
  "severity": "Low",
  "cases": "TC-05",
  "jiraKey": null,
  "keySource": null,
  "verdict": null,
  "candidates": [],
  "ref": "qa-test-run/BCIN-10482/runs/20261107-1002/findings/issues/I-10.md"
 },
 {
  "id": "BCIN-1140-android/20261114-xfunc/I-01",
  "run": "BCIN-1140-android · 20261114-xfunc",
  "issue": "I-01",
  "feature": "BCIN-1140",
  "title": "[Library Android dashboard] AutoNarrative keeps its Copy button when the application turns copy off",
  "kind": "suspected",
  "severity": "Low",
  "cases": "TC-20",
  "jiraKey": "BCIN-10817",
  "keySource": "issue file",
  "verdict": "real",
  "candidates": [],
  "ref": "qa-test-run/BCIN-1140-android/runs/20261114-xfunc/findings/issues/I-01.md"
 },
 {
  "id": "BCIN-1140-authoring/20261107-1616/I-01",
  "run": "BCIN-1140-authoring · 20261107-1616",
  "issue": "I-01",
  "feature": "BCIN-1140",
  "title": "[Application Editor] Visualization Settings preview panel never shows a preview — only the hovered setting's name",
  "kind": "confirmed",
  "severity": "Medium",
  "cases": "TC-01",
  "jiraKey": null,
  "keySource": null,
  "verdict": null,
  "candidates": [],
  "ref": "qa-test-run/BCIN-1140-authoring/runs/20261107-1616/findings/issues/I-01.md"
 },
 {
  "id": "BCIN-1140-ios/20261114-xfunc/I-01",
  "run": "BCIN-1140-ios · 20261114-xfunc",
  "issue": "I-01",
  "feature": "BCIN-1140",
  "title": "[Library iOS dashboard] Network visualization loses its Multi-Select and Show Data buttons when network interactivity is off",
  "kind": "confirmed",
  "severity": "Medium",
  "cases": "TC-20, TC-22",
  "jiraKey": "BCIN-10815",
  "keySource": "issue file",
  "verdict": "real",
  "candidates": [],
  "ref": "qa-test-run/BCIN-1140-ios/runs/20261114-xfunc/findings/issues/I-01.md"
 },
 {
  "id": "BCIN-1140-web/20261112-1011/I-01",
  "run": "BCIN-1140-web · 20261112-1011",
  "issue": "I-01",
  "feature": "BCIN-1140",
  "title": "[Library Web dashboard] Chart elements can still be selected when the application disables all visualization interactivity",
  "kind": "suspected",
  "severity": "Low",
  "cases": "TC-02",
  "jiraKey": null,
  "keySource": null,
  "verdict": null,
  "candidates": [],
  "ref": "qa-test-run/BCIN-1140-web/runs/20261112-1011/findings/issues/I-01.md"
 },
 {
  "id": "BCIN-1140-web/20261114-xfunc/I-01",
  "run": "BCIN-1140-web · 20261114-xfunc",
  "issue": "I-01",
  "feature": "BCIN-1140",
  "title": "[Library Web dashboard] AutoNarrative keeps its Copy button when the application turns copy off",
  "kind": "suspected",
  "severity": "Low",
  "cases": "TC-25",
  "jiraKey": "BCIN-10816",
  "keySource": "issue file",
  "verdict": "real",
  "candidates": [],
  "ref": "qa-test-run/BCIN-1140-web/runs/20261114-xfunc/findings/issues/I-01.md"
 },
 {
  "id": "BCIN-6386/20261117-1439/I-01",
  "run": "BCIN-6386 · 20261117-1439",
  "issue": "I-01",
  "feature": "BCIN-6386",
  "title": "[Library Report Editor] \"Remove All\" in report mode leaves the Page-by chip on screen when it empties Report Objects",
  "kind": "confirmed",
  "severity": "Medium",
  "cases": "TC-14, TC-10",
  "jiraKey": "BCIN-10866",
  "keySource": "filing table",
  "verdict": "real",
  "candidates": [],
  "ref": "qa-test-run/BCIN-6386/runs/20261117-1439/findings/issues/I-01.md"
 },
 {
  "id": "BCIN-6386/20261117-1439/I-02",
  "run": "BCIN-6386 · 20261117-1439",
  "issue": "I-02",
  "feature": "BCIN-6386",
  "title": "[Library Report Editor] \"Remove All\" refused by the view filter leaves derived metrics on the grid, with Undo enabled and no save prompt",
  "kind": "confirmed",
  "severity": "Medium",
  "cases": "TC-14, TC-10",
  "jiraKey": "BCIN-10867",
  "keySource": "filing table",
  "verdict": "real",
  "candidates": [],
  "ref": "qa-test-run/BCIN-6386/runs/20261117-1439/findings/issues/I-02.md"
 },
 {
  "id": "BCIN-6386/20261117-1439/I-03",
  "run": "BCIN-6386 · 20261117-1439",
  "issue": "I-03",
  "feature": "BCIN-6386",
  "title": "[Library Report Editor] Opening a report by its edit URL under a report-mode application removes objects from the grid only",
  "kind": "confirmed",
  "severity": "High",
  "cases": "TC-32, TC-19",
  "jiraKey": "BCIN-10864",
  "keySource": "filing table",
  "verdict": "real",
  "candidates": [],
  "ref": "qa-test-run/BCIN-6386/runs/20261117-1439/findings/issues/I-03.md"
 },
 {
  "id": "BCIN-6386/20261117-1439/I-04",
  "run": "BCIN-6386 · 20261117-1439",
  "issue": "I-04",
  "feature": "BCIN-6386",
  "title": "[Library Report Editor] After a refused removal, closing the editor discards earlier unsaved changes without a save prompt",
  "kind": "confirmed",
  "severity": "Medium",
  "cases": "TC-06",
  "jiraKey": "BCIN-10868",
  "keySource": "filing table",
  "verdict": "real",
  "candidates": [],
  "ref": "qa-test-run/BCIN-6386/runs/20261117-1439/findings/issues/I-04.md"
 },
 {
  "id": "BCIN-6386/20261117-1439/I-05",
  "run": "BCIN-6386 · 20261117-1439",
  "issue": "I-05",
  "feature": "BCIN-6386",
  "title": "[WebStation Application Editor] In German, the Information Display \"Access Granted\" column header is in Traditional Chinese",
  "kind": "confirmed",
  "severity": "Low",
  "cases": "TC-29",
  "jiraKey": "BCIN-10865",
  "keySource": "filing table",
  "verdict": "real",
  "candidates": [],
  "ref": "qa-test-run/BCIN-6386/runs/20261117-1439/findings/issues/I-05.md"
 },
 {
  "id": "BCIN-6386/20261117-1439/I-06",
  "run": "BCIN-6386 · 20261117-1439",
  "issue": "I-06",
  "feature": "BCIN-6386",
  "title": "[Library Report Editor] After a refused removal of a metric used by a derived metric, the editor panels disappear until the report is reopened",
  "kind": "confirmed",
  "severity": "Medium",
  "cases": "TC-07",
  "jiraKey": "BCIN-10869",
  "keySource": "filing table",
  "verdict": "real",
  "candidates": [],
  "ref": "qa-test-run/BCIN-6386/runs/20261117-1439/findings/issues/I-06.md"
 },
 {
  "id": "BCIN-6386/20261117-1439/I-07",
  "run": "BCIN-6386 · 20261117-1439",
  "issue": "I-07",
  "feature": "BCIN-6386",
  "title": "[Library Report Editor] In report mode, removing a derived metric with \"x\" leaves Undo enabled, and Undo restores it",
  "kind": "confirmed",
  "severity": "Medium",
  "cases": "TC-11",
  "jiraKey": "BCIN-10870",
  "keySource": "filing table",
  "verdict": "real",
  "candidates": [],
  "ref": "qa-test-run/BCIN-6386/runs/20261117-1439/findings/issues/I-07.md"
 },
 {
  "id": "BCIN-9416/20261023-1959-rerender/I-01",
  "run": "BCIN-9416 · 20261023-1959-rerender",
  "issue": "I-01",
  "feature": "BCIN-9416",
  "title": "[Report Editor] Apply after deleting a qualification from a replaced shortcut filter shows \"Report Cannot Be Executed\"",
  "kind": "confirmed",
  "severity": "High",
  "cases": "TC-131",
  "jiraKey": null,
  "keySource": null,
  "verdict": null,
  "candidates": [
   {
    "key": "BCIN-10425",
    "score": 0.33,
    "summary": "[Report Filter] It shows metada has already been changed error when I save report with shortcut filter modified",
    "escape": "ai-found"
   },
   {
    "key": "BCIN-10445",
    "score": 0.33,
    "summary": "[Report Filter] Save As new with Keep shortcut to filter unchecked changes an active report editor to paused.",
    "escape": "ai-found"
   },
   {
    "key": "BCIN-10464",
    "score": 0.33,
    "summary": "[Report Editor] User doesn't have web save template and filter privilege can save the shortcut filter during save report",
    "escape": "confirmed escape, missed at run"
   }
  ],
  "ref": "qa-test-run/BCIN-9416/runs/20261023-1959-rerender/findings/issues/I-01.md"
 },
 {
  "id": "BCIN-9416/20261023-1959-rerender/I-02",
  "run": "BCIN-9416 · 20261023-1959-rerender",
  "issue": "I-02",
  "feature": "BCIN-9416",
  "title": "[Report Editor] Save As with \"Keep shortcut to filter\" unchecked pauses an active editor",
  "kind": "confirmed",
  "severity": "Medium",
  "cases": "TC-22",
  "jiraKey": null,
  "keySource": null,
  "verdict": null,
  "candidates": [
   {
    "key": "BCIN-10445",
    "score": 0.88,
    "summary": "[Report Filter] Save As new with Keep shortcut to filter unchecked changes an active report editor to paused.",
    "escape": "ai-found"
   },
   {
    "key": "BCIN-10425",
    "score": 0.38,
    "summary": "[Report Filter] It shows metada has already been changed error when I save report with shortcut filter modified",
    "escape": "ai-found"
   },
   {
    "key": "BCIN-10464",
    "score": 0.38,
    "summary": "[Report Editor] User doesn't have web save template and filter privilege can save the shortcut filter during save report",
    "escape": "confirmed escape, missed at run"
   }
  ],
  "ref": "qa-test-run/BCIN-9416/runs/20261023-1959-rerender/findings/issues/I-02.md"
 },
 {
  "id": "BCIN-9416/20261023-1959-rerender/I-03",
  "run": "BCIN-9416 · 20261023-1959-rerender",
  "issue": "I-03",
  "feature": "BCIN-9416",
  "title": "[Report Editor] Clicking Edit on a saved report with Year in Page-by shows \"An unknown error has occurred\"",
  "kind": "suspected",
  "severity": "Medium",
  "cases": "TC-110",
  "jiraKey": null,
  "keySource": null,
  "verdict": null,
  "candidates": [
   {
    "key": "BCGM-10273",
    "score": 0.43,
    "summary": "[Report Filter] It shows unknown error when edit the embeded prompt in shortcut filter",
    "escape": "confirmed escape, missed at plan"
   },
   {
    "key": "BCIN-10425",
    "score": 0.3,
    "summary": "[Report Filter] It shows metada has already been changed error when I save report with shortcut filter modified",
    "escape": "ai-found"
   }
  ],
  "ref": "qa-test-run/BCIN-9416/runs/20261023-1959-rerender/findings/issues/I-03.md"
 },
 {
  "id": "BCIN-9416/20261023-1959-rerender/I-04",
  "run": "BCIN-9416 · 20261023-1959-rerender",
  "issue": "I-04",
  "feature": "BCIN-9416",
  "title": "[Report Editor] Save with \"Keep shortcut to filter\" checked drops the filter shortcut from a prompted report",
  "kind": "suspected",
  "severity": "High",
  "cases": "TC-60",
  "jiraKey": null,
  "keySource": null,
  "verdict": null,
  "candidates": [
   {
    "key": "BCIN-10445",
    "score": 0.63,
    "summary": "[Report Filter] Save As new with Keep shortcut to filter unchecked changes an active report editor to paused.",
    "escape": "ai-found"
   },
   {
    "key": "BCIN-10425",
    "score": 0.5,
    "summary": "[Report Filter] It shows metada has already been changed error when I save report with shortcut filter modified",
    "escape": "ai-found"
   },
   {
    "key": "BCIN-10464",
    "score": 0.5,
    "summary": "[Report Editor] User doesn't have web save template and filter privilege can save the shortcut filter during save report",
    "escape": "confirmed escape, missed at run"
   }
  ],
  "ref": "qa-test-run/BCIN-9416/runs/20261023-1959-rerender/findings/issues/I-04.md"
 },
 {
  "id": "BCIN-9416/20261023-1959-rerender/I-05",
  "run": "BCIN-9416 · 20261023-1959-rerender",
  "issue": "I-05",
  "feature": "BCIN-9416",
  "title": "[Report Editor] Apply after adding Country to a Time-prompt filter shortcut fails with a schema loading error",
  "kind": "suspected",
  "severity": "High",
  "cases": "TC-59",
  "jiraKey": null,
  "keySource": null,
  "verdict": null,
  "candidates": [
   {
    "key": "BCGM-10273",
    "score": 0.57,
    "summary": "[Report Filter] It shows unknown error when edit the embeded prompt in shortcut filter",
    "escape": "confirmed escape, missed at plan"
   },
   {
    "key": "BCGM-10180",
    "score": 0.5,
    "summary": "[Report Filter] It shows Schema loading Error when update the shortcut filter by change the embeded filter's default answer",
    "escape": "confirmed escape, missed at plan"
   }
  ],
  "ref": "qa-test-run/BCIN-9416/runs/20261023-1959-rerender/findings/issues/I-05.md"
 },
 {
  "id": "BCIN-9416/20261023-1959-rerender/I-06",
  "run": "BCIN-9416 · 20261023-1959-rerender",
  "issue": "I-06",
  "feature": "BCIN-9416",
  "title": "[Report Editor] Save dialog names the replaced Category filter instead of the new Year shortcut",
  "kind": "suspected",
  "severity": "Medium",
  "cases": "TC-12",
  "jiraKey": null,
  "keySource": null,
  "verdict": null,
  "candidates": [
   {
    "key": "BCIN-10445",
    "score": 0.4,
    "summary": "[Report Filter] Save As new with Keep shortcut to filter unchecked changes an active report editor to paused.",
    "escape": "ai-found"
   },
   {
    "key": "BCIN-10425",
    "score": 0.3,
    "summary": "[Report Filter] It shows metada has already been changed error when I save report with shortcut filter modified",
    "escape": "ai-found"
   },
   {
    "key": "BCIN-10464",
    "score": 0.3,
    "summary": "[Report Editor] User doesn't have web save template and filter privilege can save the shortcut filter during save report",
    "escape": "confirmed escape, missed at run"
   }
  ],
  "ref": "qa-test-run/BCIN-9416/runs/20261023-1959-rerender/findings/issues/I-06.md"
 },
 {
  "id": "BCIN-9416/20261023-1959-rerender/I-07",
  "run": "BCIN-9416 · 20261023-1959-rerender",
  "issue": "I-07",
  "feature": "BCIN-9416",
  "title": "[Report Editor] Removing an embedded prompt shows a Model Server \"Cannot find the Object\" error",
  "kind": "suspected",
  "severity": "Low",
  "cases": "TC-30",
  "jiraKey": null,
  "keySource": null,
  "verdict": null,
  "candidates": [
   {
    "key": "BCIN-10467",
    "score": 0.38,
    "summary": "[Report Filter] Cannot edit filter or see filter definition after answer object prompt for filter",
    "escape": "—"
   },
   {
    "key": "BCIN-10438",
    "score": 0.33,
    "summary": "[Report Filter] It shows `Intelligence Server Gateway Error: (Inbox message result is not ready.)` when save then save and view and embeded filter containing prompt",
    "escape": "—"
   }
  ],
  "ref": "qa-test-run/BCIN-9416/runs/20261023-1959-rerender/findings/issues/I-07.md"
 },
 {
  "id": "BCIN-9416/20261023-1959-rerender/I-08",
  "run": "BCIN-9416 · 20261023-1959-rerender",
  "issue": "I-08",
  "feature": "BCIN-9416",
  "title": "[Report Editor] Subtotal Page-by position reopens blank instead of None",
  "kind": "suspected",
  "severity": "Low",
  "cases": "TC-111",
  "jiraKey": null,
  "keySource": null,
  "verdict": null,
  "candidates": [],
  "ref": "qa-test-run/BCIN-9416/runs/20261023-1959-rerender/findings/issues/I-08.md"
 },
 {
  "id": "BCIN-9416/20261023-1959-rerender/I-09",
  "run": "BCIN-9416 · 20261023-1959-rerender",
  "issue": "I-09",
  "feature": "BCIN-9416",
  "title": "[Report Editor] Saving a report with an ordinary local filter shows \"This report type is not supported\"",
  "kind": "intermittent",
  "severity": "Medium",
  "cases": "TC-128",
  "jiraKey": null,
  "keySource": null,
  "verdict": null,
  "candidates": [
   {
    "key": "BCFR-6572",
    "score": 0.43,
    "summary": "[Report Filter] It shows `This report type is not supported` when i cancel execution for report containing a fitlter has prompt",
    "escape": "confirmed escape, missed at plan"
   }
  ],
  "ref": "qa-test-run/BCIN-9416/runs/20261023-1959-rerender/findings/issues/I-09.md"
 },
 {
  "id": "BCIN-9416/20261023-1959-rerender/I-10",
  "run": "BCIN-9416 · 20261023-1959-rerender",
  "issue": "I-10",
  "feature": "BCIN-9416",
  "title": "[Report Editor] Layout built while paused reverts to the original layout on Resume",
  "kind": "intermittent",
  "severity": "Medium",
  "cases": "TC-109",
  "jiraKey": null,
  "keySource": null,
  "verdict": null,
  "candidates": [],
  "ref": "qa-test-run/BCIN-9416/runs/20261023-1959-rerender/findings/issues/I-10.md"
 },
 {
  "id": "BCIN-9416/20261023-1959-rerender/I-11",
  "run": "BCIN-9416 · 20261023-1959-rerender",
  "issue": "I-11",
  "feature": "BCIN-9416",
  "title": "[Report Editor] Removed Electronics element reappears in a copied filter",
  "kind": "intermittent",
  "severity": "Medium",
  "cases": "TC-114, TC-103",
  "jiraKey": null,
  "keySource": null,
  "verdict": null,
  "candidates": [],
  "ref": "qa-test-run/BCIN-9416/runs/20261023-1959-rerender/findings/issues/I-11.md"
 },
 {
  "id": "BCIN-9416/20261023-1959-rerender/I-12",
  "run": "BCIN-9416 · 20261023-1959-rerender",
  "issue": "I-12",
  "feature": "BCIN-9416",
  "title": "[Report Editor] New report saved with Save and View loses its Revenue metric",
  "kind": "intermittent",
  "severity": "High",
  "cases": "TC-126",
  "jiraKey": null,
  "keySource": null,
  "verdict": null,
  "candidates": [
   {
    "key": "BCIN-10421",
    "score": 0.4,
    "summary": "[Report Filter] Short cut is lost after save and view",
    "escape": "ai-found"
   },
   {
    "key": "BCIN-10445",
    "score": 0.38,
    "summary": "[Report Filter] Save As new with Keep shortcut to filter unchecked changes an active report editor to paused.",
    "escape": "ai-found"
   }
  ],
  "ref": "qa-test-run/BCIN-9416/runs/20261023-1959-rerender/findings/issues/I-12.md"
 },
 {
  "id": "BCIN-9416/20261023-1959-rerender/I-13",
  "run": "BCIN-9416 · 20261023-1959-rerender",
  "issue": "I-13",
  "feature": "BCIN-9416",
  "title": "[Report Editor] Adding Revenue to a new report shows \"An error has occurred while sending a server action\"",
  "kind": "intermittent",
  "severity": "Low",
  "cases": "TC-126",
  "jiraKey": null,
  "keySource": null,
  "verdict": null,
  "candidates": [],
  "ref": "qa-test-run/BCIN-9416/runs/20261023-1959-rerender/findings/issues/I-13.md"
 },
 {
  "id": "BCIN-9416/20261023-1959-rerender/I-14",
  "run": "BCIN-9416 · 20261023-1959-rerender",
  "issue": "I-14",
  "feature": "BCIN-9416",
  "title": "[Report Editor] Reopening a saved report with a copied rich filter shows \"Application Error\" on Apply",
  "kind": "intermittent",
  "severity": "Medium",
  "cases": "TC-130",
  "jiraKey": null,
  "keySource": null,
  "verdict": null,
  "candidates": [
   {
    "key": "BCGM-10179",
    "score": 0.4,
    "summary": "[Report Filter] The saved filter can't be opened in webstation",
    "escape": "—"
   },
   {
    "key": "BCIN-10425",
    "score": 0.33,
    "summary": "[Report Filter] It shows metada has already been changed error when I save report with shortcut filter modified",
    "escape": "ai-found"
   }
  ],
  "ref": "qa-test-run/BCIN-9416/runs/20261023-1959-rerender/findings/issues/I-14.md"
 }
];
