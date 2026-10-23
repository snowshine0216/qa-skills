# Execution rules

## Where to write

For normal production runs, use the explicitly supplied or configured separate `qa-plans` data repository (standard root `~/Documents/Repository/qa-plans`). An explicitly injected fixture root may live under the primary `qa-skills` checkout's `output/` tree, per repository artifact policy. Write mutable run files to `<qa-plans-root>/<KEY>/runs/<YYYYMMDD-HHMM>/` under the resolved root. Store screenshots under `evidence/`, issue records (including recovered tool and automation problems) under `findings/issues/`, blockers under `findings/blockers/`, and exclusions under `findings/excluded/`. Create these directories explicitly in each run. Each run is new, including a selected-case rerun.

## Before you start

Read the plan through `readPlan(featureDir)` and check it with `isPlanApproved(plan)`. Exact `approved` is the only open status. Do this before browser navigation, object creation, or other live effects. Use the environment named in the plan when it differs from a default.

Resolve all existing objects through `strategy-object-inventory`; inventory presence establishes only recorded capabilities. Create all `to-create` objects before the first case. Reopen each created object, inspect its actual capability on the case's surface, and record it with `strategy-object-inventory`. If a fixture is inaccessible, unsupported, or cannot be verified, block affected cases and state the reason.

Load `strategy-test`, `playwright-cli`, and `strategy-object-inventory`. Read `login.md`, `waits.md`, and only the object-type topics needed by the plan. If a real failure needs diagnosis, load `diagnosing-bugs`.

## Case loop

Use one agent and one case at a time. For every planned step, act, check the stated observable expectation, then capture a screenshot. Refresh browser evidence after substantial state changes. Record the verification method actually used. Allow at most two recovery attempts for a tool problem. Routine successful waits and retries need no finding; a recovered tool problem in a passing case does. A blocked step stops remaining steps; preserve any already observed case failure. Without an observed failure, missing evidence supports a blocked result, never a pass.

A known product gap is blocked after one confirmation. A fixture invisible to the executing account is blocked. Treat unexpected cross-user state as possible contention and stop the affected cases until isolated. Don't turn console or network noise into a product defect without user-visible impact.

For a never-started case, retain every intended action in its finding as `Action: not attempted`, with `Actual: not observed`, zero attempts, and the reason. A deliberate exclusion is `not run`; a setup blocker can be `blocked` with zero actions and attempts. Excluded cases never become product candidates.

For a partially executed case that is blocked or stopped, preserve every performed action, timestamps, observed Actual, screenshots, and actual attempt count. Mark only untouched remaining actions `Action: not attempted` and `Actual: not observed`; explain why they stopped and how to resume. If an expectation already failed, retain `fail`; use `blocked` only when no expectation failure was observed and remaining work cannot continue, including deliberate exclusion of that work. Record the appropriate blocker or issue and link the Results row with that case result. Never zero existing attempts or replace observed Actual with `not observed`.

Write the live index after every case and the finding file as soon as the problem is seen. For each product issue, make no more than three total tries and ensure one is a fresh session: sign out, sign in, then hard reload. Record each actual attempt's timestamp, outcome, and session freshness. Report `Seen N of M`: N is reproductions and M is the actual number of attempts, at most three for this gate. List missing tries explicitly when fewer than three were attempted; planned tries are not performed tries. Before finishing, fill all four reproduction checks: completed 3 of 3 including fresh session; objects reopened and matched to the plan and permissions checked; expected result traced to an acceptance criterion, design, or linked defect; Jira-ready record complete. Name a passing neighboring control when one exists. Only issues passing every check become `product (confirmed)` and enter the Defect candidates table with Verdict, Reason, and Jira blank. Every unmet check stays `product (suspected)`, lists what is missing, its limit, and a concrete next action, and stays out of Defect candidates. Tool, automation, setup, blocker, and excluded findings never enter that table.

For a shared cause, record each stopped case, the exact step reached, and how to resume it. Keep human verdicts as the only control for later Jira work. When resuming, read the results index and every finding file, including its attempts, gate checklist, stopped cases, and human-edited cells. Put durable product lessons at `skills/strategy-test/drafts/inbox.md`; synthetic fixtures write no production lesson.

When resuming, read `test-results.md` and `findings/` before selecting a case. Preserve finished evidence and every human-edited Verdict, Reason, Approve, Jira, or Spec cell. Start a fresh timestamped partial run for selected reruns. Never change the approved plan. Put suggested corrections in Notes for next time and durable product lessons in the strategy-test inbox.
