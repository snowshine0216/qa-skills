---
name: qa-test-run
description: Execute and resume approved feature QA plans, recording live results and reproducible findings.
version: 0.1.0
command: echo "doc-only skill — follow the execution instructions in SKILL.md"
disable-model-invocation: true
---

# QA test run

Run one feature's approved `qa-plans/<KEY>/test-plan.md` sequentially. Read the [execution rules](references/execution-rules.md) before running cases, the [results format](references/results-template.md) before creating a run, and the [finding format](references/finding-template.md) when a case is blocked, excluded, or reveals an issue.

1. Load `readPlan` and `isPlanApproved` from `lib/qa-plans/readPlan.mjs`. Stop before browser or object effects unless the plan status is exactly `approved`. Honor its explicit environment over global defaults.
2. Create every `to-create` object before cases. Reopen each one, verify the planned capability on its intended surface, then record it with `strategy-object-inventory`. An inaccessible or unverified fixture blocks affected cases; never substitute an object by name alone.
3. Load `strategy-test`, `playwright-cli`, and `strategy-object-inventory`; read only the object-type topics plus login and waits needed for this plan. Diagnose a real execution failure with `diagnosing-bugs` when needed. Run one case at a time in one agent: act, verify by an observable oracle, then save a screenshot. Allow at most two recovery attempts and record recovered tool problems.
4. Create `qa-plans/<KEY>/runs/<YYYYMMDD-HHMM>/`. Update `test-results.md` after every case and write each self-contained issue, blocker, or excluded-case finding immediately. No evidence means blocked. Blocked and not-run rows state why; deliberate skips are not attempts.
5. On resume, read the index and findings first. Preserve completed evidence and human-edited verdict, reason, approval, Jira, and Spec cells. A selected rerun gets a new partial run folder; never overwrite prior results or the approved plan.
6. Keep product findings suspected until the reproduction gate in the results reference is met. Put plan suggestions in Notes for next time and durable real product lessons in `skills/strategy-test/drafts/inbox.md`. Synthetic fixtures do not add production lessons. Report unresolved cases and next action.

Record the actual environment, build, project, browser, account env-var name and role, URL, runner, tester, and runtime model when available. Use the code-engine status for runner identity when available. Optionally run `node skills/qa-test-run/scripts/benchmark.mjs --root <qa-plans>`; see the [benchmark usage](scripts/lib/benchmark/README.md).
