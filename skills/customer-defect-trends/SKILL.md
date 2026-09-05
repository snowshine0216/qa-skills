---
name: customer-defect-trends
disable-model-invocation: true
description: Manager dashboard and overlay record over the full Customer Defect population (not Customer Defect Triage).
version: 0.1.0
command: bash skills/customer-defect-trends/scripts/run.sh
---

# customer-defect-trends

Durable Trends records and (later) a manager dashboard over the **full** Customer Defect population: Jira Defects in `BCFR`, `BCED`, `BCDA`, `BCVE`, `BCIN` whose Affected Customers field is nonempty. Open and Done both count. This is not Customer Defect Triage on `:4319` and not the knowledge dashboard.

## Verbs

| Verb | Purpose |
|---|---|
| `refresh` | Snapshot Jira-as-is fields onto one `records/<KEY>.json` per Customer Defect. Overlay fields stay empty until overlay accept. Also rebuilds gitignored `live/customer-index.json` (names + `hasServiceNowCase`; never the Trends record). |
| `project` | Rebuild `projections/manager.json` from records and the customer index. Does not call Jira. |
| `serve` | Manager page on `/` and overlay clerk on `/overlay` (`0.0.0.0:4320`). Chart routes never call Jira. A missing customer index does not fetch Jira. |
| `draft-overlays` | Halt with `SPAWN_MANIFEST:` for overlay drafts (orchestrator dispatch). `--resume` writes `drafts/<KEY>.json`. Drafts are not chart state. |
| `accept-overlay` | Persist overlay fields on a Trends record. ADD Delivery surface / Capability. Rejects a gist that still matches the sanitizer. No Jira writes. |
| `export-test-planning` | Sanitized projection of Trends records. No names, no `INC`/`SN`, no `customfield_10355`, no `hasServiceNowCase`. |

## Refresh

```bash
bash skills/customer-defect-trends/scripts/run.sh refresh
bash skills/customer-defect-trends/scripts/run.sh refresh --output-dir DIR --jira-fixture PATH
```

Default output root is `<primary checkout>/output/customer-defect-trends` via `resolveMainRepoRoot`. Never `output/customer-defect-triage` and never `~/.qa-skills`. Tests inject `--output-dir`. `--jira-fixture` skips live Jira.

Record fields: key, project, Defect Release, Escalated, Regression, Issue Category, empty overlays, `created`, `firstToDoneAt`, `statusCategory`. No summary, customer names, ServiceNow ids, `hasServiceNowCase`, or derived lead time. `refresh` also requests Affected Customers (`customfield_10355`) and ServiceNow Case (`customfield_10454`) **only** to rebuild `live/customer-index.json`.

## Project

```bash
bash skills/customer-defect-trends/scripts/run.sh project --output-dir DIR
```

Reads `records/*.json` and `live/customer-index.json` (if present) and writes `projections/manager.json`. Does not call Jira. Missing index → Customer ranking caption “0 labeled; unlabeled 100%” / “index missing; run refresh,” empty bars.

## Serve

```bash
bash skills/customer-defect-trends/scripts/run.sh serve [--host 0.0.0.0] [--port 4320] [--output-dir DIR]
```

Binds `0.0.0.0:4320` by default. This is **not** Customer Defect Triage on `:4319`. Chart routes read `projections/manager.json`, records, and the customer index; they do not call Jira.

`GET /` includes standing Customer ranking (names from the index). Click a customer bar for that name’s keys. Other chart marks open Keys plus Customer breakdown of that mark. Issue detail shows stripped Affected Customers text and `hasServiceNowCase` from the index. None of those fields exist on the Trends record.

Overlay clerk is `/overlay` (Attention set first). Persist overlay fields only on accept from the clerk. Manager `/` has no accept control. Drafts stay invisible on `/`. No Jira field writes. No draft-dispatch HTTP route.

## Draft overlays

```bash
bash skills/customer-defect-trends/scripts/run.sh draft-overlays --output-dir DIR --jira-fixture PATH
bash skills/customer-defect-trends/scripts/run.sh draft-overlays --output-dir DIR --resume
```

Prints `SPAWN_MANIFEST: <path>` and stops. The calling agent dispatches `customer-defect-trends-overlay-drafter`. `--resume` writes `drafts/<KEY>.json` from the agent output. Does not call `accept-overlay`.

## Accept overlay

```bash
bash skills/customer-defect-trends/scripts/run.sh accept-overlay --output-dir DIR --key KEY --overlay '{"deliverySurface":["Library-Prompt"]}'
```

`--overlay` is a partial bundle. Independent fields. RCA class requires a gist in the same accept. Persist rejects a gist that still matches the sanitizer. No Jira field writes.

## Export test-planning

```bash
bash skills/customer-defect-trends/scripts/run.sh export-test-planning --output-dir DIR
```

Writes a sanitized projection of Trends records. Does not copy the customer ranking section, names, ServiceNow ids, `customfield_10355`, or `hasServiceNowCase`.

## Layout

See [structured-layout.md](../../docs/design/customer-defect-trends/structured-layout.md).

## Telemetry (run last)

```bash
"${QA_SKILLS_HOME:-$HOME/.qa-skills}/bin/qa-skills-telemetry" "customer-defect-trends" "success" --source "skill-tool" 2>/dev/null || true
```
