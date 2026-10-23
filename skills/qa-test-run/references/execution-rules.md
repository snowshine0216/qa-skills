# Execution rules

## Where to write

Use the primary repository's `qa-plans/<KEY>/runs/<YYYYMMDD-HHMM>/` folder for mutable run files. Keep screenshots under that run's `evidence/` and self-contained case records under `findings/`. Each run folder is new, including a selected-case rerun.

## Before you start

Read the plan through `readPlan(featureDir)` and check it with `isPlanApproved(plan)`. Exact `approved` is the only open status. Do this before browser navigation, object creation, or other live effects. Use the environment named in the plan when it differs from a default.

Resolve all existing objects through `strategy-object-inventory`; inventory presence establishes only recorded capabilities. Create all `to-create` objects before the first case. Reopen each created object, inspect its actual capability on the case's surface, and record it with `strategy-object-inventory`. If a fixture is inaccessible, unsupported, or cannot be verified, block affected cases and state the reason.

Load `strategy-test`, `playwright-cli`, and `strategy-object-inventory`. Read `login.md`, `waits.md`, and only the object-type topics needed by the plan. If a real failure needs diagnosis, load `diagnosing-bugs`.

## Case loop

Use one agent and one case at a time. For every planned step, act, check the stated observable expectation, then capture a screenshot. Refresh browser evidence after substantial state changes. Record the verification method actually used. Allow at most two recovery attempts for a tool problem. Routine successful waits and retries need no finding; a recovered tool problem in a passing case does. A blocked step blocks remaining steps in that case. No evidence supports a blocked result, never a pass.

A known product gap is blocked after one confirmation. A fixture invisible to the executing account is blocked. Treat unexpected cross-user state as possible contention and stop the affected cases until isolated. Don't turn console or network noise into a product defect without user-visible impact.

Write the live index after every case and the finding file as soon as the problem is seen. A finding names all cases stopped by a shared cause. Keep defect candidates suspected until 3/3 reproductions include a fresh session, setup and permissions are ruled out, expected behavior has a cited source, and the record is Jira-ready. Human verdicts alone control later Jira work.

When resuming, read `test-results.md` and `findings/` before selecting a case. Preserve finished evidence and every human-edited Verdict, Reason, Approve, Jira, or Spec cell. Start a fresh timestamped partial run for selected reruns. Never change the approved plan. Put suggested corrections in Notes for next time and durable product lessons in the strategy-test inbox.
