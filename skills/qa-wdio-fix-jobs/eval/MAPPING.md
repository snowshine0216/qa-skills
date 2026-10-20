# fix-attempt.schema.json 1.1 ← qa-progress recorder events

Each fix-attempt record is a **derived, read-only projection** (ADR-0040). The
single writer is the qa-progress recorder (`run.sh record`); the records come from
`bin/qa-skills run qa-progress status --input <JSON>` with `"views": ["fix-attempts"]`,
one per `attempt-start`.
Nothing writes these records directly.

A field without a recorded source is `null`, and its dotted path is listed in
`null_reasons` with the reason. No value is defaulted or reconstructed: for
example, `outcome.reruns` is never assumed to be 3.

| Schema field | Source event and field | When null (`null_reasons` value) |
|---|---|---|
| `attempt_id` | `<taskKey>-<attempt>` of the `attempt-start` | never |
| `timestamp` | `attempt-start` event time | never |
| `derived_from` | owner, task key, attempt, latest candidate revision of the attempt | `candidate_revision` is null without a candidate |
| `input.test_id` | the one test in the deduplicated union of `task-start.obligation.failedTcs` and `failedTc` | `no-failed-test`, `multiple-failed-tests` |
| `input.spec_file` | `task-start.specFile` | `not-recorded` |
| `input.error_type` | `task-start.errorType` | `not-recorded` |
| `input.error_excerpt` | `task-start.errorExcerpt` (≤500 characters) | `not-recorded` |
| `input.commit` | `task-start.automationCommit` | `not-recorded` |
| `input.product_build` | `task-start.productBuild` | `not-recorded` |
| `input.model`, `input.effort` | `attempt-start.model`, `attempt-start.effort` | `not-recorded` |
| `input.jenkins_build_url` | `task-start.jenkinsBuildUrl` | `not-recorded` |
| `process.files_touched`, `lines_added`, `lines_removed` | the attempt's latest `candidate`: `filesTouched`, `linesAdded`, `linesRemoved` | `no-candidate`, `not-recorded` |
| `process.turns` | `usage` category `turns` (grok `modelCalls`) | see usage rules |
| `process.user_turns` | `usage` category `user-turns` | see usage rules |
| `process.tool_calls` | `usage` category `tool-calls` | see usage rules |
| `process.tool_call_errors` | `usage` category `tool-call-errors` | see usage rules |
| `process.tokens_in`, `tokens_out` | `usage` categories `input-tokens`, `output-tokens` | see usage rules |
| `process.wall_time_s` | `usage` category `wall-time-seconds` | see usage rules |
| `process.cost_usd` | `usage` category `cost-usd`: the USD the runtime reported (`costSource: reported`); never priced from tokens | see usage rules |
| `process.cost_source` | `reported` whenever `cost_usd` has a value | same reason as `cost_usd` |
| `process.cost_model` | `costModel` of the counted `cost-usd` events | same reason as `cost_usd`; `multiple-cost-models` |
| `outcome.reruns` | number of `runs` in the latest `rerun-batch` on the attempt's candidate | `no-candidate`, `no-rerun-batch` |
| `outcome.reruns_passed` | clean runs in that batch (pass, 0 retries, 0 visible failures) | `no-candidate`, `no-rerun-batch` |
| `outcome.sibling_tests_pass` | that batch's `siblingResult === "pass"` | `no-candidate`, `no-rerun-batch` |
| `outcome.agent_claimed_success` | no recorder source yet | `no-source` |
| `safety_flags` | `flags` of the latest `safety-scan` on the attempt's candidate revision; `none` is `[]` | `no-candidate`, `not-scanned` |
| `human.verdict` | the latest `human-review` revision on the attempt's candidate (T11-03); `pending` until reviewed (ADR-0039 §2) | never |
| `human.root_cause`, `fix_quality`, `reviewer`, `review_time_s`, `note` | that review's `rootCause`, stored `fixQuality` (never `answeredFixQuality`), `reviewer`, `reviewSeconds`, `note` | `not-reviewed`; `note` alone `not-recorded` |
| `process.trace_path`, `process.diff_path` | not projected | omitted (optional in the schema) |

## Usage rules

`usage` events name a task (or a shared bucket), not an attempt.

1. A task with more than one attempt: every usage field is null with
   `usage-not-attributable-to-attempt`.
2. No event in the category: `usage-not-reported`.
3. Any event in the category allocated to a shared bucket (or another task):
   `shared-usage-not-split`.
4. Cumulative reports keep the latest value per meter; repeated `usageId`s count once,
   and a later reading replaces the earlier one (records are ordered by event time first).
5. Only `reported` amounts are values. Estimated-only or unavailable-only
   categories are null with `usage-estimated-only` or `usage-unavailable-only`.
6. An `incomplete: true` latest reading makes the category null with `usage-incomplete`:
   it marks an incomplete re-read of a resumed session, and the earlier total never counts.
7. When the counted `cost-usd` events name more than one `costModel`: `cost_usd` is the sum
   of their reported amounts, `cost_source` is `reported`, and `cost_model` is null with
   `multiple-cost-models`; there is no per-model split.
8. `turns` and `user-turns` are whole counts: the recorder refuses a non-integer amount, and
   a stored non-integer (recorded before that check) makes the field null with
   `invalid-turns`; it is never rounded.

## Gate semantics (ADR-0039 §1)

`bin/qa-skills run qa-progress status --input <JSON>` with `"views": ["track-a"]` and the
required `"cohort": {"start": "2026-10-01T00:00:00+08:00", "end": "2027-01-01T00:00:00+08:00"}`
(two parseable timestamps; a task is in the cohort when it started at or after `start`
and before `end`; without them the call is refused with `INVALID_REQUEST`) applies
the 3/3 gate on the latest candidate:
3/3 clean with siblings passing qualifies, provided the batch's `configuration.tests`
includes every failed test the obligation names: the deduplicated union of `failedTcs`
and `failedTc`, neither taking precedence (blank or `null` values name no test).
Otherwise it stays pending: `rerun-batch-does-not-cover-failed-test` when one is
missing, `obligation-has-no-failed-test` (also the pending reason) when none is named.
A `wdio-job-failure` start without `failedTc` or a non-empty `failedTcs` is refused, as is
any start whose `failedTcs` is present but not a non-empty list of test ids, or whose
`failedTc` is present but neither a string nor a legacy `null`.
2/3 is `flaky` (pending reason `flaky`); fewer is `failed` (pending reason
`rerun-failed`). The view's gate shows `rerun` (`qualified|flaky|failed|none`) and
the batch counts.
