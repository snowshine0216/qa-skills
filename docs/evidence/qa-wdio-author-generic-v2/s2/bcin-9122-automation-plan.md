# Automation plan — BCIN-9122

Feature: `BCIN-9122`
Suite slug: `report-sql-view`
Mode: `refactor`
Status: awaiting `--approve-plan`

`--approve-plan` attests the **canonical contract digest**, not these markdown bytes.

## Environment

| | |
|---|---|
| Env | `pq2sm` — `https://mci-pq2sm-dev.hypernow.microstrategy.com/MicroStrategyLibrary/` |
| Primary user | `tqmsuser` |

## Selected cases

| id | purpose | objects | spec_path |
|---|---|---|---|
| `TC81200_1` | Library-Report [consumption]: keep report SQL View coverage. Oracle: SQL View result. Sentinel: SQL View rows persist. | SQL View report | `tests/wdio/specs/regression/reportEditor/reportSqlView/ReportEditor_sqlView_1.spec.js` |

## Bindings

**none** (existing constants)

## Declared changes

**none**

## Spec paths

- `tests/wdio/specs/regression/reportEditor/reportSqlView/ReportEditor_sqlView_1.spec.js`

## Config path

`tests/wdio/specs/regression/config/reportEditor/reportSqlView.config.xml`

## Local command

Config: `reportSqlView.config.xml`
Cases: `TC81200_1`

## PR / CI identity

| | |
|---|---|
| Repository | `mstr-kiai/web-dossier` |
| Base | `m2021` |
| Head | `codex/bcin-9122-report-sql-view` |
| Title | `BCIN-9122; keep report SQL View coverage` |
| Config file | `reportSqlView.config.xml` |

## Out of scope

This skill does not create objects or users.
