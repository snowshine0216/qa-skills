# Backtest infrastructure (T3.5), tec-l-1183620

Owner approval 2026-11-25 ("approve with the backtest"; scope in
[the handoff](../../../handoffs/2026-11-25-formal-integration.md#owner-approval-bombadil-backtest-2026-11-25-in-chat-approve-with-the-backtest)).
All scripts read credentials from `ENV_FILE` (default `./.env`, main checkout) and print none. The lab host's TLS
chain is self-signed: run them with `NODE_TLS_REJECT_UNAUTHORIZED=0` (as `skills/library-language-users` does).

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
| `lane-fixture.mjs list\|inventory\|folder\|copy` | the lane's own REST session: search reports, list its My Reports, copy a report into it |
| `precheck-lane.mjs <app> <report> <out>` | Playwright, no save: the chip "x" removes from Report Objects under the app |
| `close-lane-sessions.mjs` | the per-run logout: closes every connection of the lane user only (admin monitors API) |

## Evidence

- Precheck 2026-11-25 07:33Z on Tutorial "Unit Sales Paged" (`FA055E5B408A9A7ABA47C6A001E8D72C`, opened, never saved):
  9 "x" icons; "x" on Subcategory removed it from the grid and from Report Objects (8 → 7); Undo stayed disabled.
  Output: `output/formal-backtest/precheck-*/precheck.json` + screenshots (main checkout, gitignored).
- `close-lane-sessions.mjs` after it: 2 connections closed, 0 left.
