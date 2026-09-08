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
| `refresh` | Publish `snapshots/<id>/` and atomic `CURRENT.json` only after one terminal assessment per active key (`insufficient_evidence` allowed). Halted dispatch is not a completed full refresh. Overlay fields stay empty until overlay accept. Automatic acceptance is not enabled. Also rebuilds the snapshot live customer index (names + `hasServiceNowCase`; never the Trends record). |
| `project` | Rebuild `projections/manager.json` from records, matching drafts, and the customer index. Does not call Jira. |
| `serve` | Manager page on `/` and overlay clerk on `/overlay` (`0.0.0.0:4320`). Chart routes never call Jira. A missing customer index does not fetch Jira. |
| `draft-overlays` | Halt with `SPAWN_MANIFEST:` for overlay drafts (orchestrator dispatch). `--resume` writes `drafts/<KEY>.json`. Drafts fill manager overlay charts until stamp. |
| `accept-overlay` | Persist overlay fields on a Trends record and rebuild `manager.json`. ADD Delivery surface / Capability. Rejects a gist that still matches the sanitizer. No Jira writes. Overlay accept is human. Automatic acceptance requires a separately authorized, unexpired policy event and is **not enabled**. |
| `export-test-planning` | Sanitized projection of Trends records plus analytics summaries and T/C/O overlap counts. No names, no `INC`/`SN`, no `customfield_10355`, no `hasServiceNowCase`. |
| `shadow-migrate` | Compare a baseline snapshot tree to `--output-dir` without writing the baseline. Does not invent legacy hashes. |
| `cutover` | Point `CURRENT.json` at `--to` when that snapshot exists. Does not enable automatic acceptance. |
| `rollback` | Restore `CURRENT.json` to `--to` and append a rollback event. Overlay-accepts and review events stay byte-for-byte. |

## Refresh

```bash
bash skills/customer-defect-trends/scripts/run.sh refresh
bash skills/customer-defect-trends/scripts/run.sh refresh --output-dir DIR --jira-fixture PATH
```

Default output root is `<primary checkout>/output/customer-defect-trends` via `resolveMainRepoRoot`. Never `output/customer-defect-triage` and never `~/.qa-skills`. Tests inject `--output-dir`. `--jira-fixture` skips live Jira.

`refresh` publishes `snapshots/<id>/` and an atomic `CURRENT.json` pointer only after every active key has one terminal assessment (`insufficient_evidence` is a valid terminal outcome). Halted assessment dispatch is not a completed full refresh. It recomputes clocks from Jira history. Overlay fields stay empty until a human overlay accept. Automatic acceptance requires a separately authorized, unexpired policy event; it is **not enabled**. Assessment sidecars (`customer-defect-trends-assessment/v1`) are not overlay v1 drafts. Refresh also writes `delivery/census.json` and `analytics/{metrics,families,matrix,memberships}` on the snapshot. Without an injected analytics input those metrics are withheld or uncertified (`analytics-input-absent`); omitted defects are not a measured zero-escape rate. Customer-first discovery share stays deferred.

Record fields: key, project, Defect Release, Build Number (`customfield_10044` as `reportBuild`), Escalated, Regression, Issue Category, empty overlays, `created`, `firstToDoneAt`, `statusCategory`. No summary, customer names, ServiceNow ids, `hasServiceNowCase`, or derived lead time. `refresh` also requests Affected Customers (`customfield_10355`) and ServiceNow Case (`customfield_10454`) **only** to rebuild the snapshot `live/customer-index.json`.

## Project

```bash
bash skills/customer-defect-trends/scripts/run.sh project --output-dir DIR
```

Reads `records/*.json`, matching `drafts/<KEY>.json`, `live/customer-index.json` (if present), and snapshot `analytics/metrics.json` (if present) and writes `projections/manager.json`. Drafts fill Delivery surface / Capability / RCA until stamp; stamped record fields win. Analytics summaries carry status/value/reason and counts, not customer names. Does not call Jira. Missing index → Customer ranking caption “0 labeled; unlabeled 100%” / “index missing; run refresh,” empty bars. Calendar-shaped Defect Release tracks `YY.MM` names on or after `25.10` through `26.10`, with no `.01` patch, excluding `26.12`. It has Volume and Fix lead time tabs with All / Escalated / Regression chips. Report-build calendar is same-month `YY.MM` from the named month and is independent of Defect Release assignment and of the chart window. Volume plots Report-build (`reportBuild` calendar) and Release assignment (Defect Release). Names and summaries stay off the Trends record.

## Serve

```bash
bash skills/customer-defect-trends/scripts/run.sh serve [--host 0.0.0.0] [--port 4320] [--output-dir DIR]
```

Binds `0.0.0.0:4320` by default. This is **not** Customer Defect Triage on `:4319`. Chart routes read `projections/manager.json`, records, and the customer index; they do not call Jira. Chart and bucket/issue-detail routes apply matching drafts until stamp; records stay unlabeled.

`GET /` includes standing Customer ranking (names from the index). Click a customer bar for that name’s keys. Other chart marks open Keys plus Customer breakdown of that mark. Issue detail shows stripped Affected Customers text and `hasServiceNowCase` from the index. None of those fields exist on the Trends record.

Overlay clerk is `/overlay` (Attention set first). Persist overlay fields only on accept from the clerk. Manager `/` has no accept control. Drafts fill Delivery surface / Capability / RCA charts on `/` until stamp. No Jira field writes. No draft-dispatch HTTP route.

Quantitative metrics pin the same CURRENT snapshot: `GET /api/metrics`, `GET /api/metrics/:metricId` (numerator/denominator membership), `GET /api/metrics/:metricId/cell?cellId=` (validation-matrix cell), `GET /api/investigation`, and `GET /api/prevention`. These routes do not include customer names, `INC`/`SN`, or `hasServiceNowCase`. Unsupported rates are withheld (`value: null` plus reason), not invented zeros.

Manager `/`, clerk `/overlay`, drawers, and export pin that same snapshot. Quantitative metrics, investigation, and prevention recommendations (trial/expand/revise/retire with unmet conditions and costs) are on `/`. There is no automatic release clearance. Calendar series that compare ticket counts share one scale. `shadow-migrate`, `cutover`, and `rollback` do not invent legacy hashes.

## Draft overlays

```bash
bash skills/customer-defect-trends/scripts/run.sh draft-overlays --output-dir DIR --jira-fixture PATH
bash skills/customer-defect-trends/scripts/run.sh draft-overlays --output-dir DIR --resume
```

Prints `SPAWN_MANIFEST: <path>` and stops. The calling agent dispatches `customer-defect-trends-overlay-drafter`. `--resume` writes `drafts/<KEY>.json` from the agent output. Does not call `accept-overlay`.

Unlabeled live corpus is filled by batched `draft-overlays` (25 keys / spawn, ~38 batches for 938), orchestrator dispatch of `customer-defect-trends-overlay-drafter`, then `--resume`. Serve does not write drafts. GET `/` has no accept. Stamp rebuilds `manager.json`; overlay accept is human. Assessment sidecars are not v1 drafts and never auto-accept overlay fields.

## Accept overlay

```bash
bash skills/customer-defect-trends/scripts/run.sh accept-overlay --output-dir DIR --key KEY --overlay '{"deliverySurface":["Library-Prompt"]}'
```

`--overlay` is a partial bundle. Independent fields. RCA class requires a gist in the same accept. Persist rejects a gist that still matches the sanitizer. No Jira field writes.

## Export test-planning

```bash
bash skills/customer-defect-trends/scripts/run.sh export-test-planning --output-dir DIR
```

Writes a sanitized projection of Trends records plus analytics summaries and T/C/O overlap counts. Does not copy the customer ranking section, names, ServiceNow ids, `customfield_10355`, or `hasServiceNowCase`.

## Driver findings

Driver findings are descriptive associations (risk difference / risk ratio on eligible mature units). Causal claims require a validated CDA proof; a large association does not upgrade claim kind. Fitted driver models are disabled (`deferred` / `fitted-models-disabled`). The first new investigation batch is capped at five families. Fixture checks do not authorize live CDA.

## Prevention

Sole-user approval binds the exact proposal, version, and evidence digest. Self-review is not independent audit. Detection replay, process rehearsal, and evidence-repair have distinct verification gates. Only one preventive trial is active at a time. Adoption and customer outcomes stay separate from implementation completion. Insufficient exposure is inconclusive, not proof of prevention. Causal savings are withheld. Gap-miner handoff never auto-publishes organizational knowledge.

## Layout

See [structured-layout.md](../../docs/design/customer-defect-trends/structured-layout.md).

## Telemetry (run last)

```bash
"${QA_SKILLS_HOME:-$HOME/.qa-skills}/bin/qa-skills-telemetry" "customer-defect-trends" "success" --source "skill-tool" 2>/dev/null || true
```
