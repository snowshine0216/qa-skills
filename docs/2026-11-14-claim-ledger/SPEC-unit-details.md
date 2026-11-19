# SPEC: unit details, verify and author evidence, cost per feature (2026-11-18)

Owner feedback of 2026-11-18 on the RTT verify and New feature test tabs. Builds on
`SPEC-data-accuracy.md` §4.5 (units panel), §4.7/§4.9 (evidence) and `SPEC-stage-2-receipts.md`.

## 1. What the owner saw, and the cause

| # | Where | Seen | Cause |
|---|---|---|---|
| R1 | RTT verify · Cost · time · model | no cost for the two verifies of 2026-11-18 (BCED-8036, BCVE-11686) | Claude Code writes `cost-state` only when a session **exits**. Session `df5ecbea` (both verifies, strategy-test) exited 15:51; the last collect ran 15:26 and read `NO_USAGE`. The next collect reads $14.47 and 59.7 min active. The page never said why. |
| R2 | RTT verify | reads the Grok bots' contract (`evidence.json`, "Jira Bot · QA-Test Bot") | The bots are being retired; RTT verify is done by `strategy-test` sessions that stamp `output/rtt-verify/<KEY>/<run>/receipts/session-*.json` (`strategy-test/interaction-skills/rtt-verify-receipt.md`). |
| R3 | "AI fell back to a person (block)" → Show the N | lists every verify (all 43 as misses) | The units panel lists every unit of the rate. |
| R3b | verify units, all tables | Title, Feature, Why, Evidence empty | `unitSummary` names only defect, run-finding and plan-scenario units; verify metrics give no reasons; verify rows have no evidence bundle. |
| N1 | New feature test · Plans that reached approval → Evidence | `NOT_EVIDENCE_TARGET` | Plan rows (`kind: plan`) are not an evidence target, but the button is shown. |
| N2 | Defects on your features discovered by AI → Show 53 | Why empty | `defect.discovery-coverage` gives no reasons. |
| N3 | Authored PRs merged → Show 7 | 5 pending rows are author **runs with no PR** | `author.merged` counts every author row; a run that never opened a PR is not a PR. |
| N3b | author.* units | Title, Feature, Why, Evidence empty; contract TCs show only the PR | as R3b; contract units carry no TC. |
| N4 | Customer escapes → Show 82 | lists all 82 defects | as R3. |
| N5 | By feature | one cost column for the whole function | per-skill cost not split. |

## 2. Decisions (owner intent, 2026-11-18; defaults taken where noted, reversible)

1. **Why is automatic, plus your note** (owner 2026-11-18). Every unit's Why is the rule that put
   it in its group, written by the scorecard from the data (e.g. "ai-verify-blocked on 2026-11-12:
   the AI handed it to a person"). Owner answers stay a tag. New: a **note** per unit that the owner
   types in the panel (for later error analysis). It is saved to `corrections.jsonl` as field `note`
   (append-only, same file and same loopback-only rule as answers: 403 READ_ONLY from the LAN),
   never changes a number, and shows under the Why.
2. **Hits-only panels.** For `verify.fallback` and `escape.rate` the panel lists only the hits
   (handed to a person; customer escapes, with defect detail). The rest is one line: "43 decided by
   the AI (pass or fail), not listed". Escape rate's population is shown as a **filter JQL**, not a
   key list (owner 2026-11-18): `issuetype = Defect AND created >= "<cutoff>" AND (parent in (<tested
   features>) OR issue in linkedIssues("<feature>") OR …)`, with a copy button and a Jira link, and a
   note that Jira's count may differ from the scorecard's (Duplicate and archived defects are left
   out here). Zero hits → the group shows 0 and "None.".
3. **RTT verify is strategy-test only.** Label "RTT verify (strategy-test)". Under `rtt-verify/`
   only session stamps count; a bot `evidence.json` there is ignored (not quarantined).
4. **Sessions behind the spend.** Every function's Cost · time · model section lists the sessions
   behind the total: start, skills, run folders (tickets), model, USD, active time, or why there is
   none in words. `NO_USAGE` on a Claude session reads "no cost record yet: Claude Code writes it
   when the session ends; the next collect after that reads it".
5. **Author units are feature automation PRs** (owner 2026-11-18). Real list: 25557 → BCIN-1140,
   25444 → BCIN-10482, 25357 → BCIN-9416, 25313 → BCIN-152 (its body names BCIN-9416 by mistake),
   25162 → BCED-7586. Today the scorecard has only 25557 and 25357.
   - **A PR joins a feature by, in order:** the PR a run recorded (`pr.json` / `task.pr_url`); the
     PR's changed files include the run contract's `spec_paths`; the feature key in the PR's keys,
     TC ids (`<KEY>_nn`) or branch name. The run's `repo` being empty no longer blocks a join (it
     dropped 25162).
   - **PRs with no author run count** (owner): a merged automation PR naming a new-feature key
     (25444) is a unit, marked "no qa-wdio-author run found".
   - **A run with no PR** is left out with its reason: "superseded: <PR> of <KEY>" or "no PR
     opened (run <status>)".
   - **Rule going forward:** qa-wdio-author records every PR it creates, including one opened after
     the pipeline stopped. New verb `run.sh record-pr <KEY> --run <run-id> --url <PR url>` writes the
     run's `pr.json` (`source: manual`) and `task.pr_url`; SKILL.md requires it whenever a feature PR
     is opened outside the `pr` stage. The scorecard fetches that PR; merged = valid.
   - **Backfill:** 25313 (BCIN-152), 25357 (BCIN-9416) and 25162 (BCED-7586) get `record-pr` into
     their latest run folder. The owner runs those three commands (they write into `output/`).
6. **Contract coverage from the PR's files** (owner 2026-11-18). A contract TC counts as authored
   when a merged PR of its feature changed the TC's `spec_path`. The reader keeps each TC's
   `purpose` (cut at 200 characters) and `spec_path`. A contract unit's key is the TC id, its title
   the purpose. Why: "<PR> changed <spec_path>" or "no merged PR of <KEY> changed <spec_path>".
7. **Evidence for verify, author and plan rows.**
   - verify: Jira state (label, label date, resolved, reopened, eligibility), and each
     `output/rtt-verify/<KEY>/<run>/` folder: `results.md`, screenshots, session receipt with cost.
   - author: PR link, merged and first-CI state, run status and stages, contract TCs, the run's
     `HANDOFF.md` and `reports/*.md`.
   - plan: plan folder files (`test-plan.md`, frozen draft, briefing), status, case counts and the
     plan sessions.
   Served files widen to `rtt-verify/` (`.md`, images, `receipts/session-*.json`) and
   `qa-wdio-author/` (`.md` only). Network logs (`*-network.txt`) and other JSON are never served.
8. **Cost per feature, per skill.** The By feature table gets qa-test-plan, qa-test-run and
   qa-wdio-author cost columns and the existing total, plus an "All features" row. A session that
   paid for rows of two features shows in both, marked "shared"; the All features row counts each
   session once, so it equals the function's Spend. Reported values only (never split or
   estimated); an unreported session lowers the cell's coverage (`k / n sessions`).

## 3. Out of scope

Turnaround units. Automation review units. Jira parent/link lookups for PR keys.

## 4. Acceptance

- Each item in §1 has a test that failed before the change.
- On a scratch copy of the live data: the fallback panel lists only blocks (0 today), the verify
  coverage panel has title, feature, why and evidence for every unit; plan evidence opens; author
  pending lists only PRs; escape rate lists only customer escapes with a JQL line; By feature shows
  three skill costs and a total whose All features row equals Spend.
- Desktop and 390 px screenshots under `output/playwright/harness-scorecard/ud-*.png`.
