# Stage 3 — Lifecycle Registry and Notification Partitions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Persist customer-defect lifecycle history and create exactly three idempotent notification streams: unprocessed, processing, and closed.

**Architecture:** Append immutable domain events to a filesystem-backed event store and derive atomic issue snapshots through pure reducers. Lifecycle partitioning uses Jira Done status, Jira in-progress status, and explicit acknowledgement events. A material-state fingerprint creates an outbox event only when externally meaningful state changes; fetch timestamps and unchanged scheduled runs never create notifications.

**Tech Stack:** Node.js 22+ ESM, Vitest, `node:fs/promises`, SHA-256 content identities, Stage 1 source records, Stage 2 consolidation records.

## Global Constraints

- Stage 2 must be green before implementation begins.
- Append-only events are authoritative; projections are rebuildable caches.
- Event creation uses exclusive file creation and content-derived IDs.
- No Teams network call occurs in this stage; only outbox records and rendered fixture summaries are produced.
- Closed status always wins partition precedence.
- An unchanged issue can remain visible in a dashboard but must not create a new outbox event.
- Initial historical backfill never creates Teams outbox records unless explicitly enabled.

## Entry Gate

```bash
bash skills/customer-defect-triage/scripts/run.sh require-gate --stage 2
```

Expected: exit `0` and print `Stage 2 gate: green`.

## Binding Partition Rules

```js
export const derivePartition = ({ jiraStatusCategory, acknowledgedAt }) => {
  if (jiraStatusCategory === 'done') return 'closed'
  if (jiraStatusCategory === 'indeterminate' || acknowledgedAt) return 'processing'
  return 'unprocessed'
}
```

Definitions:

- **Unprocessed:** Jira is open, not in an in-progress status category, and no reviewer has acknowledged the current lifecycle generation.
- **Processing:** Jira is open and either Jira reports an in-progress status category or a reviewer has acknowledged the current lifecycle generation.
- **Closed:** Jira status category is Done, regardless of whether consolidation was complete before closure.

Acknowledgement applies only to the current lifecycle generation. Reopening increments `lifecycleGeneration`; an earlier acknowledgement does not silently acknowledge the reopened defect.

## Exit Green-Light Contract

Stage 3 is green only when:

1. Event replay reconstructs exactly the same snapshot as incremental reduction.
2. Every issue belongs to exactly one partition.
3. Repeating an unchanged sync creates zero new events and zero outbox records.
4. Unprocessed → processing, processing → closed, and closed → reopened transitions produce the expected partition event.
5. Failed or unsent outbox records remain pending without being duplicated.
6. Historical backfill creates snapshots but no outbox records by default.
7. The reviewer approves the lifecycle timeline and three partition digests.

## File Map

| File | Responsibility |
|---|---|
| `scripts/lib/domain-event.mjs` | Event schema, validation, and content identity |
| `scripts/lib/event-store.mjs` | Append/read immutable events |
| `scripts/lib/issue-state.mjs` | Pure snapshot reducer |
| `scripts/lib/partition.mjs` | Exact unprocessed/processing/closed rules |
| `scripts/lib/material-fingerprint.mjs` | Pure notification-relevant fingerprint |
| `scripts/lib/outbox.mjs` | Create and query pending delivery records |
| `scripts/lib/projection-store.mjs` | Atomic issue and digest projections |
| `scripts/lib/sync-run.mjs` | Orchestrate sanitized source, consolidation, state, and outbox |
| `scripts/lib/backfill.mjs` | Populate state without default notification |

## Interfaces Produced

```js
export const createDomainEvent = ({ type, issueKey, lifecycleGeneration, occurredAt, payload }) => ({
  schemaVersion: 1,
  eventId: 'sha256-hex',
  type: 'issue.observed',
  issueKey,
  lifecycleGeneration,
  occurredAt,
  payload,
})

export const reduceIssueState = (state, event) => ({
  issueKey: event.issueKey,
  lifecycleGeneration: 1,
  partition: 'unprocessed',
  primaryOwner: null,
  triage: null,
  closureRevision: null,
})

export const buildNotificationFingerprint = (snapshot) => 'sha256-hex'

export const createOutboxRecord = ({ snapshot, previousSnapshot, createdAt }) => ({
  outboxId: 'sha256-hex',
  stream: 'unprocessed',
  status: 'pending',
  issueKey: snapshot.issueKey,
  fingerprint: 'sha256-hex',
})
```

### Task 1: Create the immutable event store and replayable reducer

**Files:**
- Create: `skills/customer-defect-triage/scripts/lib/domain-event.mjs`
- Create: `skills/customer-defect-triage/scripts/lib/event-store.mjs`
- Create: `skills/customer-defect-triage/scripts/lib/issue-state.mjs`
- Test: `skills/customer-defect-triage/scripts/test/event-store.test.mjs`
- Test: `skills/customer-defect-triage/scripts/test/issue-state.test.mjs`

**Interfaces:**
- Produces: `createDomainEvent`, `appendEvent`, `readIssueEvents`, `reduceIssueState`

- [ ] **Step 1: Write failing immutability and replay tests**

```js
it('does not append a duplicate event ID', async () => {
  await appendEvent(ROOT, EVENT)
  const repeated = await appendEvent(ROOT, EVENT)
  expect(repeated).toEqual({ appended: false, eventId: EVENT.eventId })
})

it('replay equals incremental reduction', () => {
  const replayed = EVENTS.reduce(reduceIssueState, emptyIssueState('BCDA-1'))
  const incremental = reduceIssueState(
    EVENTS.slice(0, -1).reduce(reduceIssueState, emptyIssueState('BCDA-1')),
    EVENTS.at(-1),
  )
  expect(replayed).toEqual(incremental)
})
```

- [ ] **Step 2: Run and observe red**

Run: `npx vitest run skills/customer-defect-triage/scripts/test/event-store.test.mjs skills/customer-defect-triage/scripts/test/issue-state.test.mjs`

Expected: FAIL because event modules are absent.

- [ ] **Step 3: Implement exclusive append and pure replay**

Store each event as `events/{issueKey}/{eventId}.json` using the filesystem `wx` flag. Sort replay by `(occurredAt, eventId)`. Never update an existing event file.

- [ ] **Step 4: Run event tests**

Run: `npx vitest run skills/customer-defect-triage/scripts/test/event-store.test.mjs skills/customer-defect-triage/scripts/test/issue-state.test.mjs`

Expected: all tests pass, including corrupted-event refusal and stable ordering.

- [ ] **Step 5: Commit the event foundation**

```bash
git add skills/customer-defect-triage/scripts/lib/domain-event.mjs skills/customer-defect-triage/scripts/lib/event-store.mjs skills/customer-defect-triage/scripts/lib/issue-state.mjs skills/customer-defect-triage/scripts/test
git commit -m "feat(customer-defects): add replayable lifecycle event store"
```

### Task 2: Derive lifecycle generations and partitions

**Files:**
- Create: `skills/customer-defect-triage/scripts/lib/partition.mjs`
- Test: `skills/customer-defect-triage/scripts/test/partition.test.mjs`
- Modify: `skills/customer-defect-triage/scripts/lib/issue-state.mjs`

**Interfaces:**
- Produces: `derivePartition({ jiraStatusCategory, acknowledgedAt })`
- Produces event types: `issue.acknowledged`, `issue.closed`, `issue.reopened`

- [ ] **Step 1: Write the exhaustive partition table test**

```js
it.each([
  [{ jiraStatusCategory: 'new', acknowledgedAt: null }, 'unprocessed'],
  [{ jiraStatusCategory: 'new', acknowledgedAt: '2026-08-03T01:00:00Z' }, 'processing'],
  [{ jiraStatusCategory: 'indeterminate', acknowledgedAt: null }, 'processing'],
  [{ jiraStatusCategory: 'done', acknowledgedAt: null }, 'closed'],
  [{ jiraStatusCategory: 'done', acknowledgedAt: '2026-08-03T01:00:00Z' }, 'closed'],
])('derives %j as %s', (input, expected) => {
  expect(derivePartition(input)).toBe(expected)
})
```

Add a reopening test proving generation increments and acknowledgement clears.

- [ ] **Step 2: Run and observe red**

Run: `npx vitest run skills/customer-defect-triage/scripts/test/partition.test.mjs`

Expected: FAIL because partition logic is absent.

- [ ] **Step 3: Implement closed-first partition precedence**

Detect a closure when previous status category is not Done and current is Done. Detect reopening on Done → non-Done. Closure revision is the Jira `updated` timestamp plus status/changelog identity.

- [ ] **Step 4: Run partition and reducer tests**

Run: `npx vitest run skills/customer-defect-triage/scripts/test/partition.test.mjs skills/customer-defect-triage/scripts/test/issue-state.test.mjs`

Expected: all lifecycle cases pass.

- [ ] **Step 5: Commit lifecycle partitioning**

```bash
git add skills/customer-defect-triage/scripts/lib/partition.mjs skills/customer-defect-triage/scripts/lib/issue-state.mjs skills/customer-defect-triage/scripts/test/partition.test.mjs
git commit -m "feat(customer-defects): partition lifecycle notification streams"
```

### Task 3: Add material fingerprints and the delivery outbox

**Files:**
- Create: `skills/customer-defect-triage/scripts/lib/material-fingerprint.mjs`
- Create: `skills/customer-defect-triage/scripts/lib/outbox.mjs`
- Test: `skills/customer-defect-triage/scripts/test/material-fingerprint.test.mjs`
- Test: `skills/customer-defect-triage/scripts/test/outbox.test.mjs`

**Interfaces:**
- Produces: `buildNotificationFingerprint(snapshot)`
- Produces: `createOutboxRecord`, `appendOutboxRecord`, `listPendingOutbox`

- [ ] **Step 1: Write failing material-change tests**

Fingerprint input is exactly:

```js
({
  partition,
  jiraStatus,
  resolution,
  priority,
  primaryOwnerAccountId,
  reproductionState,
  informationState,
  ownerReviewState,
  closureRevision,
})
```

Tests must prove fetch time, summary whitespace, comment formatting, and display-name changes do not alter the fingerprint. Priority, account ID, triage state, partition, and closure revision must alter it.

- [ ] **Step 2: Run and observe red**

Run: `npx vitest run skills/customer-defect-triage/scripts/test/material-fingerprint.test.mjs skills/customer-defect-triage/scripts/test/outbox.test.mjs`

Expected: FAIL because fingerprint/outbox modules are absent.

- [ ] **Step 3: Implement content-addressed outbox creation**

Use `sha256(issueKey + stream + fingerprint)` as `outboxId`. Write pending outbox files exclusively; delivery state is added as separate immutable events in Stage 6.

- [ ] **Step 4: Run idempotency tests**

Run: `npx vitest run skills/customer-defect-triage/scripts/test/material-fingerprint.test.mjs skills/customer-defect-triage/scripts/test/outbox.test.mjs`

Expected: unchanged runs create zero new outbox records; material transitions create exactly one.

- [ ] **Step 5: Commit outbox identity**

```bash
git add skills/customer-defect-triage/scripts/lib/material-fingerprint.mjs skills/customer-defect-triage/scripts/lib/outbox.mjs skills/customer-defect-triage/scripts/test
git commit -m "feat(customer-defects): create material-change notification outbox"
```

### Task 4: Build sync, backfill, acknowledgement, and projections

**Files:**
- Create: `skills/customer-defect-triage/scripts/lib/projection-store.mjs`
- Create: `skills/customer-defect-triage/scripts/lib/sync-run.mjs`
- Create: `skills/customer-defect-triage/scripts/lib/backfill.mjs`
- Test: `skills/customer-defect-triage/scripts/test/sync-run.test.mjs`
- Test: `skills/customer-defect-triage/scripts/test/backfill.test.mjs`
- Modify: `skills/customer-defect-triage/scripts/cli.mjs`

**Interfaces:**
- Produces CLI verbs: `sync`, `backfill`, `acknowledge BCDA-10880`, `rebuild-projections`
- Produces projections: `snapshot.json`, `partitions/unprocessed.json`, `partitions/processing.json`, `partitions/closed.json`

- [ ] **Step 1: Write failing end-to-end lifecycle tests**

Test one issue through first-seen unprocessed, repeated unchanged sync, acknowledgement, processing update, closure, repeated closure, reopening, and second closure. Assert outbox counts `[1, 0, 1, 0, 1, 0, 1, 1]` for those transitions.

- [ ] **Step 2: Run and observe red**

Run: `npx vitest run skills/customer-defect-triage/scripts/test/sync-run.test.mjs skills/customer-defect-triage/scripts/test/backfill.test.mjs`

Expected: FAIL because orchestration is absent.

- [ ] **Step 3: Implement the Input → Transform → Output pipeline**

The I/O edge reads Stage 1/2 records and events; pure transforms calculate new events/snapshots/outbox; the output edge appends events/outbox and atomically replaces projections. Backfill passes `emitNotifications: false` unless the explicit CLI flag is present.

- [ ] **Step 4: Commit the Stage 3 candidate**

```bash
git add skills/customer-defect-triage
git commit -m "feat(customer-defects): complete lifecycle and outbox gate"
```

- [ ] **Step 5: Run Stage 3 tests on the committed candidate and render the gate timeline**

```bash
npx vitest run skills/customer-defect-triage/scripts/test/event-store.test.mjs skills/customer-defect-triage/scripts/test/issue-state.test.mjs skills/customer-defect-triage/scripts/test/partition.test.mjs skills/customer-defect-triage/scripts/test/material-fingerprint.test.mjs skills/customer-defect-triage/scripts/test/outbox.test.mjs skills/customer-defect-triage/scripts/test/sync-run.test.mjs skills/customer-defect-triage/scripts/test/backfill.test.mjs
bash skills/customer-defect-triage/scripts/run.sh replay-lifecycle --fixture skills/customer-defect-triage/scripts/test/fixtures/lifecycle-timeline.json --output-dir "${QA_SKILLS_HOME:-$HOME/.qa-skills}/output/customer-defect-triage/gates/stage-3"
```

Expected: zero failures; the replay reports the exact event/outbox sequence.

- [ ] **Step 6: Review and write the green gate**

After approving `lifecycle-timeline.md` and all three partition digests:

```bash
bash skills/customer-defect-triage/scripts/run.sh write-gate --stage 3 --automated A1,A2,A3,A4 --eyeball E1,E2 --decision green
```

## Verification — Automated Checks (Blocking)

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Event replay and projection equality | `npx vitest run skills/customer-defect-triage/scripts/test/event-store.test.mjs skills/customer-defect-triage/scripts/test/issue-state.test.mjs` | Exit 0 |
| A2 | Exclusive partition assignment and reopening | `npx vitest run skills/customer-defect-triage/scripts/test/partition.test.mjs` | Exit 0 |
| A3 | Material-change idempotency | `npx vitest run skills/customer-defect-triage/scripts/test/material-fingerprint.test.mjs skills/customer-defect-triage/scripts/test/outbox.test.mjs` | Exit 0 |
| A4 | Backfill and lifecycle integration | `npx vitest run skills/customer-defect-triage/scripts/test/sync-run.test.mjs skills/customer-defect-triage/scripts/test/backfill.test.mjs` | Exit 0; default backfill outbox count 0 |

## Verification — Eyeball Checks

| # | What to look at | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Full lifecycle timeline | Open the Stage 3 timeline | First discovery, acknowledgement, closure, reopen, and second closure are chronological and individually explained | `${QA_SKILLS_HOME}/output/customer-defect-triage/gates/stage-3/lifecycle-timeline.md` |
| E2 | Three partition digests | Open `unprocessed.md`, `processing.md`, and `closed.md` | Each issue appears in exactly one file; totals equal the full snapshot count | `${QA_SKILLS_HOME}/output/customer-defect-triage/gates/stage-3/partitions/` |

## Coverage Map

| Milestone claim | Proven by |
|---|---|
| Lifecycle state is durable and replayable | A1, E1 |
| Notifications are split into exactly three streams | A2, E2 |
| Already-seen unchanged issues are not requeued | A3, E1 |
| Backfill cannot flood Teams by default | A4 |
