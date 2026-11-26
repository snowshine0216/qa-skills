# Backtest infrastructure (T3.5), tec-l-1183620

Owner approval 2026-11-25 ("approve with the backtest"; scope in
[the handoff](../../../handoffs/2026-11-25-formal-integration.md#owner-approval-bombadil-backtest-2026-11-25-in-chat-approve-with-the-backtest)).
All scripts read credentials from `ENV_FILE` (default `./.env`, or the primary checkout's `.env` from a linked worktree) and print none. The lab host's TLS
chain is signed by a CA in the macOS system store: run them with `node --use-system-ca` (or `NODE_OPTIONS=--use-system-ca`) (Node 23.8+; checked 2026-11-25,
HTTP 200). Do not turn TLS checks off for the process (`NODE_TLS_REJECT_UNAUTHORIZED=0`), which the first runs did.
The Playwright scripts still pass `ignoreHTTPSErrors: true`; Chrome trusts the same store, so it can go after one
live check.

## What exists (created 2026-11-25)

| Object | Id | Notes |
|---|---|---|
| User `formal-backtest-1` | `FFC37EF5A24FCDD5DFDAFD9F678970D3` | dedicated, non-shared; groups Everyone + Group1 (role Normal Users); credentials `QA_FORMAL_BACKTEST_{USER,PASS,URL}` in `.env` only. Account gate: PASS (no bypass privileges). 108 Tutorial privileges, including 73/74 (Web Report Objects), 71, 75, 206/209, 219; lacks the desktop 63/64/67/68/70, which the report-mode "x" does not need (precheck below) |
| Application `APP_FORMAL_BACKTEST_ReportMode` | `6B59ABCDB05047AB8692F7C756A46ADA` | copy of the default application's settings with Remove Objects = Remove from the report (`dropZoneRemoveFromReportByDefault: true`), `openInEditWithDataMode: false`; persistent (custom applications on this host were deleted by others twice on 2026-11-25: check it before each run with `create-app.mjs`, which reuses it by name) |

Not done: assigning the existing `ViewEditDashboardReportDocument` role to the user. REST refuses role-member PATCH
(`addElements` on `/members/<project>` → 400; the inbox notes the UI is needed) and the precheck shows it is not needed.

## Scripts

| Script | What |
|---|---|
| `rest.mjs` | env reader + admin REST session |
| `inspect-lane.mjs <PREFIX>` | read-only: groups, roles and Tutorial privileges of `<PREFIX>_USER` |
| `create-lane.mjs` | creates the user (idempotent); writes the generated password to `.env` before the REST call |
| `create-app.mjs` | creates or reuses the report-mode application and reads the setting back |
| `lane-fixture.mjs list\|inventory\|folder\|copy\|delete` | the lane's own REST session: search reports, list its My Reports, copy a report into it, delete a backtest copy (only an `RPT_FORMAL_` report in its own My Reports) |
| `precheck-lane.mjs <app> <report> <out>` | Playwright, no save: the chip "x" removes from Report Objects under the app |
| `close-lane-sessions.mjs` | the per-run logout: closes every connection of the lane user only, on every cluster node (admin monitors API) |
| `inspect-fixtures.mjs <out> <Fn=id>...` | reads each fixture copy's editor layout (default application, no save; one fresh login per fixture, 8 s settle) |
| `report-def.mjs <id>...` | read-only: a report's definition through the modeling service (`RAW=<n>` prints the raw JSON) |
| `build-f8.mjs <app> <id> <out>` | reduces the F8 copy to Category + Revenue with the report-mode "x" and saves it in place |
| `probe-open.mjs <path> <png>` | debug: log in, open one URL, report units and API errors |
| `probe-close-path.mjs <start path> <chip> <out>` | round 2 (2026-11-26): consumption → Edit (or a direct `/edit` start), one chip "x", title-bar Close, Don't Save, Back; records each URL, report vs grid mode, the save question's markup and the page's API requests (ids masked). Presses only Edit, the chip "x", Close and Don't Save; `PROFILE_ROOT` holds its Chrome profile |

## Evidence

- Precheck 2026-11-25 07:33Z on Tutorial "Unit Sales Paged" (`FA055E5B408A9A7ABA47C6A001E8D72C`, opened, never saved):
  9 "x" icons; "x" on Subcategory removed it from the grid and from Report Objects (8 → 7); Undo stayed disabled.
  Output: `output/formal-backtest/precheck-*/precheck.json` + screenshots (main checkout, gitignored).
- `close-lane-sessions.mjs` after it: 2 connections closed, 0 left.
- Fixtures 2026-11-25 07:40–08:23Z: F1–F6 and F8 copied into the lane's My Reports (`lane-fixture.mjs copy`; sources only
  read), layouts read back, F3 and F8 replaced (F3 from the 10886 repro report with thresholds on Cost; F8's first
  source had a Text prompt), F8 reduced and saved (201) and verified over REST. Ids, layouts and deviations from the
  catalog: [../fixtures/built.json](../fixtures/built.json); inventory records written with `strategy-object-inventory
  record` (7 rows, `created_by_run: formal-integration-T3.5`). F7 is the never-saved blank-report URL.
- Round 2 (2026-11-26): the predefined My Reports folder (`api/folders/preDefined/20`, used by `lane-fixture.mjs
  inventory`) now answers an empty list and `lane-fixture.mjs folder` names another folder id (`8B6C…`) than
  built.json (`3962…`), while all 7 copies are still in `.../formal-backtest-1)/My Reports` (search) and read by id
  with their 2026-11-25 `dateModified`. Round 2 therefore checked the inventory by id (name, dateModified, version of
  each built.json fixture, plus the name search) before and after every batch.
- Library session trap: navigating to an editor URL right after login gave "Session Timed Out" on 6 of 7 fixtures;
  waiting ~8 s on Library home first fixed it (all 6 loaded).
