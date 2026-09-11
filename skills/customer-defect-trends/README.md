# customer-defect-trends CLI

Operator guide for `bash skills/customer-defect-trends/scripts/run.sh`. Discovery metadata lives in [SKILL.md](SKILL.md). Default output root is the primary checkout `output/customer-defect-trends/` (never `customer-defect-triage`, never `~/.qa-skills`). Manager UI: `http://127.0.0.1:4320/` after `serve`.

## New: `ingest-cohort`

Builds the **Jira Release Feature census** for one `YY.MM` and publishes Metrics + the Feature details table onto the **already published** snapshot. It does not recrawl the Customer Defect population.

```bash
# live 25.12 (Jira + published snapshot records)
bash skills/customer-defect-trends/scripts/run.sh ingest-cohort --release 25.12

# tests
bash skills/customer-defect-trends/scripts/run.sh ingest-cohort \
  --release 25.12 --output-dir DIR --jira-fixture PATH
```

`--release` is required and must match `YY.MM`. Missing or invalid token → exit 2.

Expected live stdout for 25.12 (counts can move if Jira membership changes):

```
ingested cohort jira-release-25.12 (31 features, 509 test, 67 customer)
wrote …/snapshots/<id>/projections/manager.json (942 records)
```

Then open `/` and confirm: caption **Jira Release 25.12 · 31 features · k/n features with diffs**, volume **31**, T/C **509/67**, Feature details **31** rows, Code churn a number or **—** (never 0 for an empty harvest), header population **942**. Calendar Features-released at 25.12 is **31**. Churn LOC is plotted only if that month passes the majority-diff gate.

This verb also harvests Story/Task children, Jira comments, and `gh search prs "<KEY>" --owner mstr-kiai` with title `^KEY[;:]`, then `gh pr view --json files,additions,deletions` (serialized). Captured PRs get `loc`; missing diffs omit `loc`. Empty `prs` is allowed (count 0, churn `—`). `--jira-fixture` never shells out. A total `gh` outage during diffs throws `diff-harvest-failed` and does not persist all-missing. C→Feature tagging is `tag-introductions` / `accept-introduction`, not this verb. `project` still does not call Jira or `gh`.

## Other verbs

| Verb | Jira? | Notes |
|---|---|---|
| `refresh` | yes (unless `--jira-fixture`) | Publishes snapshot + CURRENT after assessments |
| `project` | no | Rebuilds `manager.json`; optional `--analytics-input`, `--delivery-index-dir` |
| `ingest-cohort` | yes (unless `--jira-fixture`) | Feature census + Story/PR harvest + PR file stats for `--release`; fixture path does not call live `gh` |
| `serve` | no | `:4320` manager `/` and clerk `/overlay` |
| `draft-overlays` / `accept-overlay` | draft may fetch; accept no | Overlay RCA is *why missed*, not *which Feature introduced* |
| `tag-introductions` / `accept-introduction` | tag no (records are inlined); accept may GET Affected Customers | C→Feature stamp (`--feature KEY` or `none`). `--resume` writes drafts and does not stamp. Automatic acceptance is not enabled. |
| `export-test-planning` | no | Sanitized export |
| `shadow-migrate` / `cutover` / `rollback` | no | Snapshot pointer ops |

Automatic overlay/introduction acceptance is **not enabled**.
