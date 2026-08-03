# Stage 7 — Scheduled Pilot and Controlled Cutover Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Run the complete customer-defect workflow on a safe Jenkins schedule, prove it in shadow mode, canary all three Teams streams, and cut over from the legacy qanalyst notifier with a recorded rollback path.

**Architecture:** One idempotent `run-once` command acquires a lease, fetches open/changed/tracked Jira issues, consolidates new revisions, reduces lifecycle events, synchronizes closure knowledge, builds outbox records, optionally delivers Teams messages, writes projections, and advances the Jira watermark. Jenkins triggers this command every 30 minutes during Shanghai business hours. Shadow and canary policies are data files evaluated by deterministic pilot reports.

**Tech Stack:** Node.js 22+ ESM, Vitest, Bash, Jenkins Declarative Pipeline, Jira/LLM/Teams credentials injected from Jenkins, Stage 1–6 skill components.

## Global Constraints

- Stage 6 must be green before implementation begins.
- Scheduled work uses Jenkins; do not add GitHub Actions.
- Jenkins and the review server share one persistent `QA_SKILLS_HOME` filesystem.
- Only one `run-once` process may write operational state at a time.
- The Jira watermark uses a two-hour overlap and advances after durable source/event/outbox/knowledge writes, independent of Teams success.
- Shadow mode creates cards and delivery plans but performs no Teams POST.
- Production notification starts only after explicit human canary approval.
- The legacy qanalyst notifier is disabled only after the new production job completes two green live runs.

## Entry Gate

```bash
bash skills/customer-defect-triage/scripts/run.sh require-gate --stage 6
```

Expected: exit `0` and print `Stage 6 gate: green`.

## Run-Once Order

```text
1. Validate Stage 6 gate and configuration
2. Acquire execution lease
3. Read watermark and subtract two-hour overlap
4. Fetch current open scope + changed scope including Done + tracked open keys
5. Persist sanitized source revisions
6. Consolidate every unseen source revision
7. Append lifecycle/ownership events and rebuild issue projections
8. Synchronize every new closure record and eligible knowledge draft
9. Create material-change outbox records
10. Deliver pending streams unless --shadow
11. Write run report and advance source watermark
12. Release execution lease
```

A failure before step 11 keeps the old watermark; the next run safely replays the overlap. Delivery failures do not roll back source state because outbox records remain durable.

## Jenkins Schedule

```groovy
cron(TZ='Asia/Shanghai', 'H/30 8-18 * * 1-5')
```

This schedules two runs per hour from 08:00 through 18:59 on weekdays. Jenkins `disableConcurrentBuilds()` is supplemented by the skill's filesystem lease because manual runs and another process can bypass Jenkins job-level exclusion.

## Shadow and Cutover Gates

### Shadow minimum

- Five consecutive business days.
- At least 50 successful scheduled runs.
- Zero missing issue keys in daily live reconciliation.
- Zero duplicate outbox IDs or repeated unchanged notification plans.
- 100% of observed closure transitions synchronized to operational knowledge.
- 100% of model/schema failures visible as unprocessed retryable items.
- At least 98% scheduled-run success; every failed run has a classified reason.

### Canary minimum

- Two consecutive scheduled runs using test Teams endpoints.
- At least one fixture/live-safe message for each stream.
- Human approval of totals, owner labels, triage status, closed knowledge status, and links.
- No production mentions during canary.

### Production cutover

- Switch Jenkins credentials from test to production webhooks.
- Complete two green production runs.
- Confirm the same outbox event ID is not sent twice.
- Disable the qanalyst legacy customer-defect notification schedule.
- Record the cutover time, approver, qanalyst rollback action, and first new-system run IDs.

## Exit Green-Light Contract

Stage 7 is green only when:

1. Lease and watermark replay tests pass.
2. The full `run-once` fixture is idempotent across interruption points.
3. Jenkins configuration passes static tests and uses credential bindings only.
4. Shadow minimums are met and approved.
5. All three canary streams are approved.
6. Two production runs are green before legacy notification is disabled.
7. Rollback is tested without deleting state or knowledge.
8. Full repository tests pass on the cutover commit.

## File Map

| File | Responsibility |
|---|---|
| `scripts/lib/execution-lease.mjs` | Exclusive run lease and stale-lease takeover |
| `scripts/lib/source-cursor.mjs` | Watermark, overlap, and monotonic advancement |
| `scripts/lib/run-once.mjs` | Ordered end-to-end orchestration |
| `config/pilot-policy.json` | Shadow/canary thresholds and minimums |
| `scripts/lib/pilot-report.mjs` | Deterministic rollout metric evaluation |
| `Jenkinsfile.customer-defect-triage` | Scheduled shadow/live pipeline |
| `tests/integration/customer-defect-jenkins.test.mjs` | Pipeline safety/static contract tests |
| `docs/customer-defect-triage-operations.md` | Setup, server, monitoring, cutover, and rollback runbook |

## Interfaces Produced

```js
export const acquireExecutionLease = async ({ root, runId, now, ttlMs }, deps) => ({
  acquired: true,
  leaseId: 'run-id',
})

export const sourceWindow = ({ watermark, overlapMs }) => ({
  since: '2026-08-03T00:00:00.000Z',
  previousWatermark: '2026-08-03T02:00:00.000Z',
})

export const runOnce = async ({ mode, now }, deps) => ({
  status: 'success',
  source: {},
  consolidation: {},
  lifecycle: {},
  knowledge: {},
  outbox: {},
  delivery: {},
})

export const evaluatePilot = ({ runs, policy }) => ({
  decision: 'green',
  metrics: {},
  failures: [],
})
```

### Task 1: Add execution lease and source watermark

**Files:**
- Create: `skills/customer-defect-triage/scripts/lib/execution-lease.mjs`
- Create: `skills/customer-defect-triage/scripts/lib/source-cursor.mjs`
- Test: `skills/customer-defect-triage/scripts/test/execution-lease.test.mjs`
- Test: `skills/customer-defect-triage/scripts/test/source-cursor.test.mjs`

**Interfaces:**
- Produces: `acquireExecutionLease`, `releaseExecutionLease`, `sourceWindow`, `advanceWatermark`

- [ ] **Step 1: Write failing concurrency and overlap tests**

```js
it('rejects a second active writer', async () => {
  await acquireExecutionLease({ root: ROOT, runId: 'run-1', now: NOW, ttlMs: 1_800_000 }, DEPS)
  await expect(acquireExecutionLease({ root: ROOT, runId: 'run-2', now: NOW, ttlMs: 1_800_000 }, DEPS))
    .rejects.toThrow('CUSTOMER_DEFECT_RUN_ACTIVE')
})

it('subtracts a two-hour cursor overlap', () => {
  expect(sourceWindow({ watermark: '2026-08-03T10:00:00.000Z', overlapMs: 7_200_000 }).since)
    .toBe('2026-08-03T08:00:00.000Z')
})
```

Also test stale-lease evidence, monotonic watermark refusal, and failure not advancing the cursor.

- [ ] **Step 2: Run and observe red**

Run: `npx vitest run skills/customer-defect-triage/scripts/test/execution-lease.test.mjs skills/customer-defect-triage/scripts/test/source-cursor.test.mjs`

Expected: FAIL because lease/cursor modules are absent.

- [ ] **Step 3: Implement exclusive lease and atomic cursor**

Create the lease using `wx`; include run ID, process ID, Jenkins build URL when present, acquisition time, and expiry. Stale takeover appends an audit event. Advance cursor by atomic temporary-file rename only after the durable pipeline phase succeeds.

- [ ] **Step 4: Run lease/cursor tests**

Run: `npx vitest run skills/customer-defect-triage/scripts/test/execution-lease.test.mjs skills/customer-defect-triage/scripts/test/source-cursor.test.mjs`

Expected: all concurrency, stale, overlap, and monotonic cases pass.

- [ ] **Step 5: Commit scheduler state primitives**

```bash
git add skills/customer-defect-triage/scripts/lib/execution-lease.mjs skills/customer-defect-triage/scripts/lib/source-cursor.mjs skills/customer-defect-triage/scripts/test
git commit -m "feat(customer-defects): add scheduled run lease and cursor"
```

### Task 2: Compose the idempotent run-once pipeline

**Files:**
- Create: `skills/customer-defect-triage/scripts/lib/run-once.mjs`
- Test: `skills/customer-defect-triage/scripts/test/run-once.test.mjs`
- Modify: `skills/customer-defect-triage/scripts/cli.mjs`

**Interfaces:**
- Produces CLI: `run-once --shadow` and `run-once --notify`
- Produces: `run-report.json` and `run-report.md`

- [ ] **Step 1: Write failing orchestration tests**

Inject spies for all 12 ordered phases. Assert order, lease release in `finally`, no notify call in shadow mode, cursor behavior on failures before/after outbox creation, and identical final state after retrying every interruption point.

- [ ] **Step 2: Run and observe red**

Run: `npx vitest run skills/customer-defect-triage/scripts/test/run-once.test.mjs`

Expected: FAIL because orchestration is absent.

- [ ] **Step 3: Implement explicit phase data flow**

Pass immutable outputs from one phase into the next. Do not let modules read global current-run state. Run reports include counts, durations, source window, retries, outbox IDs, knowledge IDs, and delivery IDs without issue body text.

- [ ] **Step 4: Run interruption and idempotency tests**

Run: `npx vitest run skills/customer-defect-triage/scripts/test/run-once.test.mjs`

Expected: all phase-order and retry-equivalence cases pass.

- [ ] **Step 5: Commit the runnable pipeline**

```bash
git add skills/customer-defect-triage/scripts/lib/run-once.mjs skills/customer-defect-triage/scripts/test/run-once.test.mjs skills/customer-defect-triage/scripts/cli.mjs
git commit -m "feat(customer-defects): compose idempotent scheduled run"
```

### Task 3: Add the Jenkins scheduled job

**Files:**
- Create: `Jenkinsfile.customer-defect-triage`
- Create: `tests/integration/customer-defect-jenkins.test.mjs`
- Create: `docs/customer-defect-triage-operations.md`

**Interfaces:**
- Jenkins credentials: `jira-base-url`, `jira-email`, `jira-api-token`, `customer-defect-llm-base-url`, `customer-defect-llm-api-key`, `customer-defect-llm-model`, and three customer-defect Teams webhook credentials
- Jenkins parameter: `DELIVERY_MODE` with `shadow|notify`, default `shadow`

- [ ] **Step 1: Write failing Jenkins static-contract tests**

Tests parse the file as text and require:

- `disableConcurrentBuilds()`
- timeout of 25 minutes
- the Shanghai weekday schedule
- `DELIVERY_MODE` default `shadow`
- credential bindings for Jira, model, and all three Teams streams
- `npm ci`, focused smoke tests, Stage 6 gate check, and `run-once`
- no literal webhook, token, password, or GitHub Actions reference

- [ ] **Step 2: Run and observe red**

Run: `npx vitest run tests/integration/customer-defect-jenkins.test.mjs`

Expected: FAIL because the pipeline file is absent.

- [ ] **Step 3: Implement the declarative pipeline and operations runbook**

The job uses a persistent `${HOME}/.qa-skills` state root, masks credentials, archives only sanitized run/gate reports, and marks the build failed when `run-once` exits nonzero. The runbook documents server start, health check, initial no-notify backfill, shadow monitoring, canary, production switch, and rollback.

- [ ] **Step 4: Run Jenkins contract tests**

Run: `npx vitest run tests/integration/customer-defect-jenkins.test.mjs`

Expected: all schedule, secret, concurrency, and command-order checks pass.

- [ ] **Step 5: Commit scheduled execution**

```bash
git add Jenkinsfile.customer-defect-triage tests/integration/customer-defect-jenkins.test.mjs docs/customer-defect-triage-operations.md
git commit -m "feat(customer-defects): schedule guarded Jenkins runs"
```

### Task 4: Evaluate the five-day shadow pilot

**Files:**
- Create: `skills/customer-defect-triage/config/pilot-policy.json`
- Create: `skills/customer-defect-triage/scripts/lib/pilot-report.mjs`
- Test: `skills/customer-defect-triage/scripts/test/pilot-report.test.mjs`
- Modify: `skills/customer-defect-triage/scripts/cli.mjs`

**Interfaces:**
- Produces CLI: `evaluate-pilot --latest-business-days 5`
- Produces: `pilot-report.json`, `pilot-report.md`, `missed-issues.md`, `duplicate-events.md`

- [ ] **Step 1: Write failing policy-boundary tests**

Test 49/50 runs, 4/5 business days, 97.99/98% success, one/zero source mismatch, one/zero duplicate outbox, and 99.99/100% closure knowledge coverage.

- [ ] **Step 2: Run and observe red**

Run: `npx vitest run skills/customer-defect-triage/scripts/test/pilot-report.test.mjs`

Expected: FAIL because pilot evaluation is absent.

- [ ] **Step 3: Implement deterministic shadow evaluation**

Count only completed scheduled runs. Reconcile one daily Jira sample using Stage 1 logic. Treat retryable model failures as visible coverage, not success; they must remain in the unprocessed projection.

- [ ] **Step 4: Run the shadow job and evaluate after minimum duration**

```bash
bash skills/customer-defect-triage/scripts/run.sh evaluate-pilot --latest-business-days 5 --output-dir "${QA_SKILLS_HOME:-$HOME/.qa-skills}/output/customer-defect-triage/gates/stage-7/shadow"
```

Expected: exit `0` and `decision: green` only when every minimum is satisfied.

- [ ] **Step 5: Review shadow mismatches and approve canary**

The reviewer inspects the pilot report, all mismatch files, the proposed-owner Stage 4 disposition, and dry-run Teams cards before changing Jenkins `DELIVERY_MODE` for the test-webhook canary.

- [ ] **Step 6: Commit pilot policy and evaluator**

```bash
git add skills/customer-defect-triage/config/pilot-policy.json skills/customer-defect-triage/scripts/lib/pilot-report.mjs skills/customer-defect-triage/scripts/test/pilot-report.test.mjs skills/customer-defect-triage/scripts/cli.mjs
git commit -m "feat(customer-defects): enforce shadow pilot thresholds"
```

### Task 5: Canary, production cutover, and rollback proof

**Files:**
- Modify: `docs/customer-defect-triage-operations.md`
- Create: `skills/customer-defect-triage/scripts/lib/cutover-record.mjs`
- Test: `skills/customer-defect-triage/scripts/test/cutover-record.test.mjs`
- Modify: `skills/customer-defect-triage/scripts/cli.mjs`

**Interfaces:**
- Produces CLI: `record-cutover`, `record-rollback`, `verify-live-run`
- Produces: `cutover-record.json`, `rollback-proof.json`

- [ ] **Step 1: Write failing cutover-record tests**

Require approver, two green production run IDs, three webhook delivery evidence IDs, legacy notifier disposition, rollback command, commit SHA, and timestamp. Reject cutover when either live run has duplicate delivery IDs or missing closure knowledge.

- [ ] **Step 2: Run and observe red**

Run: `npx vitest run skills/customer-defect-triage/scripts/test/cutover-record.test.mjs`

Expected: FAIL because cutover records are absent.

- [ ] **Step 3: Implement immutable cutover/rollback evidence**

Cutover records are append-only operational artifacts outside Git. Rollback stops the new Jenkins notification job and re-enables the qanalyst notifier; it does not delete events, outbox, or knowledge.

- [ ] **Step 4: Run canary and production verification**

Use the Jenkins parameterized job for two test-webhook canary runs. After human approval, switch credential bindings to production and verify two live runs:

```bash
bash skills/customer-defect-triage/scripts/run.sh verify-live-run --latest 2 --output-dir "${QA_SKILLS_HOME:-$HOME/.qa-skills}/output/customer-defect-triage/gates/stage-7/live"
```

Expected: exit `0`; all three streams have delivery evidence and no duplicate event ID.

- [ ] **Step 5: Commit final code and operations documentation**

```bash
git add skills/customer-defect-triage docs/customer-defect-triage-operations.md Jenkinsfile.customer-defect-triage tests/integration/customer-defect-jenkins.test.mjs
git commit -m "feat(customer-defects): complete scheduled production cutover"
```

- [ ] **Step 6: Run final repository verification on the committed candidate**

```bash
python3 /Users/xuyin/.codex/skills/.system/skill-creator/scripts/quick_validate.py skills/customer-defect-triage
npm test
git diff --check
```

Expected: all commands exit `0`.

- [ ] **Step 7: Record cutover and close the final gate**

After two green production runs and explicit approval to disable the legacy notifier:

```bash
bash skills/customer-defect-triage/scripts/run.sh write-gate --stage 7 --automated A1,A2,A3,A4,A5 --eyeball E1,E2,E3 --decision green
```

## Verification — Automated Checks (Blocking)

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Lease, cursor overlap, and recovery | `npx vitest run skills/customer-defect-triage/scripts/test/execution-lease.test.mjs skills/customer-defect-triage/scripts/test/source-cursor.test.mjs` | Exit 0 |
| A2 | Full run interruption idempotency | `npx vitest run skills/customer-defect-triage/scripts/test/run-once.test.mjs` | Exit 0 |
| A3 | Jenkins schedule and credential safety | `npx vitest run tests/integration/customer-defect-jenkins.test.mjs` | Exit 0 |
| A4 | Shadow policy | `bash skills/customer-defect-triage/scripts/run.sh evaluate-pilot --latest-business-days 5 --output-dir "${QA_SKILLS_HOME:-$HOME/.qa-skills}/output/customer-defect-triage/gates/stage-7/shadow"` | Exit 0; decision green |
| A5 | Full repository and live-run health | `npm test && bash skills/customer-defect-triage/scripts/run.sh verify-live-run --latest 2 --output-dir "${QA_SKILLS_HOME:-$HOME/.qa-skills}/output/customer-defect-triage/gates/stage-7/live"` | Exit 0 |

## Verification — Eyeball Checks

| # | What to look at | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Five-day shadow report | Open Stage 7 shadow report | No missed Jira changes, duplicate outbox IDs, or unsynced closures; failures are classified | `${QA_SKILLS_HOME}/output/customer-defect-triage/gates/stage-7/shadow/pilot-report.md` |
| E2 | Test-chat canary | Open the three canary cards in the test Teams chat | Correct stream, count, page, assignee, triage, closure, and knowledge labels; no production mentions | Canary message evidence in Stage 7 gate directory |
| E3 | Production cutover and rollback | Review cutover record and execute rollback in notification-disabled mode | Two live runs are green; legacy disable/reenable steps are explicit; no state deletion occurs | `${QA_SKILLS_HOME}/output/customer-defect-triage/gates/stage-7/cutover-record.json` and `rollback-proof.json` |

## Coverage Map

| Milestone claim | Proven by |
|---|---|
| Scheduled runs cannot overlap or miss timestamp boundaries | A1, A3 |
| The complete pipeline is retry-safe | A2 |
| Shadow performance is measured before notifications | A4, E1 |
| Three streams pass controlled canary and production delivery | A5, E2 |
| Legacy cutover is reversible and auditable | E3 |
