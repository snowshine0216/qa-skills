# Execution rules

## Where to write

Use the primary repository's `qa-plans/<KEY>/runs/<YYYYMMDD-HHMM>/` folder for mutable run files. Store screenshots under `evidence/`, issue records (including recovered tool and automation problems) under `findings/issues/`, blockers under `findings/blockers/`, and exclusions under `findings/excluded/`. Create these directories explicitly in each run. Each run is new, including a selected-case rerun.

## Before you start

Read the plan through `readPlan(featureDir)` and check it with `isPlanApproved(plan)`. Exact `approved` is the only open status. Do this before browser navigation, object creation, or other live effects. Use the environment named in the plan when it differs from a default.

Resolve all existing objects through `strategy-object-inventory`; inventory presence establishes only recorded capabilities. Create all `to-create` objects before the first case. Reopen each created object, inspect its actual capability on the case's surface, and record it with `strategy-object-inventory`. If a fixture is inaccessible, unsupported, or cannot be verified, block affected cases and state the reason.

Load `strategy-test`, `playwright-cli`, and `strategy-object-inventory`. Read `login.md`, `waits.md`, and only the object-type topics needed by the plan. If a real failure needs diagnosis, load `diagnosing-bugs`.

## Case loop

Use one agent and one case at a time. For every planned step, act, check the stated observable expectation, then capture a screenshot. Refresh browser evidence after substantial state changes. Record the verification method actually used. Allow at most two recovery attempts for a tool problem. Routine successful waits and retries need no finding; a recovered tool problem in a passing case does. A blocked step blocks remaining steps in that case. No evidence supports a blocked result, never a pass.

A known product gap is blocked after one confirmation. A fixture invisible to the executing account is blocked. Treat unexpected cross-user state as possible contention and stop the affected cases until isolated. Don't turn console or network noise into a product defect without user-visible impact.

For every deliberately excluded case, retain each intended case action in its finding and mark each one `Action: not attempted`. Record `Actual: not observed`, zero attempts, and why the case was excluded. Keep its result `not run` when skipped before execution or `blocked` when work began and then stopped; excluded cases never become product candidates.

Write the live index after every case and the finding file as soon as the problem is seen. For each product issue, make no more than three total tries and ensure one is a fresh session: sign out, sign in, then hard reload. Record the timestamp, outcome, session freshness, and `Seen N of 3` in Attempts. Before finishing, fill all four reproduction checks: 3 of 3 including fresh session; objects reopened and matched to the plan and permissions checked; expected result traced to an acceptance criterion, design, or linked defect; Jira-ready record complete. Name a passing neighboring control when one exists. Only issues passing every check become `product (confirmed)` and enter the Defect candidates table with Verdict, Reason, and Jira blank. Every unmet check stays `product (suspected)`, lists what is missing, its limit, and a concrete next action, and stays out of Defect candidates. Tool, automation, setup, blocker, and excluded findings never enter that table.

For a shared cause, record each stopped case, the exact step reached, and how to resume it. Keep human verdicts as the only control for later Jira work. When resuming, read the results index and every finding file, including its attempts, gate checklist, stopped cases, and human-edited cells. Put durable product lessons at `skills/strategy-test/drafts/inbox.md`; synthetic fixtures write no production lesson.

When resuming, read `test-results.md` and `findings/` before selecting a case. Preserve finished evidence and every human-edited Verdict, Reason, Approve, Jira, or Spec cell. Start a fresh timestamped partial run for selected reruns. Never change the approved plan. Put suggested corrections in Notes for next time and durable product lessons in the strategy-test inbox.
