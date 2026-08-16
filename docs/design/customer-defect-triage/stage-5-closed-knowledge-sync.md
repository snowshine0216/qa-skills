# Stage 5 — Closed Defect Knowledge Synchronization Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Synchronize every customer-defect closure into an idempotent operational knowledge inventory and admit only validated, reusable lessons into `strategy-knowledge` drafts.

**Architecture:** A closure event creates one versioned closed-defect record per `(issueKey, lifecycleGeneration, closureRevision)`. All valid closure records enter the operational inventory and `strategy-knowledge` raw source inventory. A deterministic readiness gate distinguishes complete reusable lessons from incomplete closure history; only ready records may compile into draft articles. Reopening marks the previous closure record superseded without deleting it.

**Tech Stack:** Node.js 22+ ESM, Vitest, Stage 3 event/outbox model, Stage 2 evidence records, `strategy-knowledge` raw collection and draft compilation.

## Global Constraints

- Stage 4 must be green before implementation begins, regardless of whether its proposal disposition is `display-approved` or `shadow-retained`.
- Every closure is synchronized operationally; incomplete knowledge is retained with an explicit readiness reason.
- No closed record contains raw customer content, credentials, or private connection details.
- Knowledge facts retain Jira/comment/changelog provenance.
- Proposed-owner predictions are excluded unless backed by an accepted human review event.
- Raw inventory synchronization is automatic and idempotent; reviewed promotion remains human-controlled.
- Reopened issues never silently overwrite or delete earlier closure knowledge.

## Entry Gate

```bash
bash skills/customer-defect-triage/scripts/run.sh require-gate --stage 4
```

Expected: exit `0` and print `Stage 4 gate: green`.

## Knowledge Layers

| Layer | Contains | Automatic |
|---|---|---|
| Operational closure inventory | Every sanitized closure revision, including incomplete cases | Yes |
| `strategy-knowledge` raw source | Every validated closure record and readable closed-defect summary | Yes |
| Draft article | Evidence-qualified root cause, workaround/fix, reproduction lesson, or accepted ownership fact | Yes, after deterministic admission |
| Reviewed article | Human-promoted trusted knowledge | No; existing promotion workflow |

## Closed Record Contract

```js
const closedDefectRecord = {
  schemaVersion: 1,
  issueKey: 'BCDA-10880',
  lifecycleGeneration: 1,
  closureRevision: 'sha256-hex',
  closedAt: '2026-08-03T08:00:00.000Z',
  jira: {
    status: 'Done',
    resolution: 'Fixed',
    primaryOwnerAccountId: 'jira-account-id',
  },
  triage: {
    reproductionState: 'confirmed',
    informationState: 'ready',
  },
  lessons: {
    rootCause: [],
    workaround: [],
    fix: [],
    acceptedOwnershipFacts: [],
  },
  provenance: [],
  knowledgeReadiness: {
    status: 'ready',
    reasons: [],
  },
  supersededByReopen: null,
}
```

## Exit Green-Light Contract

Stage 5 is green only when:

1. Every closure fixture creates exactly one operational record.
2. Repeated closure synchronization creates no duplicate record or raw collection.
3. Reopening marks the prior record superseded and a later reclosure creates a new revision.
4. Incomplete closures remain in operational/raw inventory with explicit readiness reasons.
5. Only ready records compile to draft articles.
6. Proposed ownership without accepted human feedback is absent from reusable knowledge.
7. Secret scanning reports zero violations across operational, raw, and draft outputs.
8. A reviewer approves ready and incomplete knowledge examples.

## File Map

| File | Responsibility |
|---|---|
| `scripts/lib/closed-record.mjs` | Pure closure-record construction and validation |
| `scripts/lib/knowledge-readiness.mjs` | Deterministic reusable-knowledge admission |
| `scripts/lib/closed-inventory.mjs` | Idempotent operational record persistence |
| `scripts/lib/knowledge-sync.mjs` | Raw collection and draft compilation orchestration |
| `scripts/lib/closed-summary.mjs` | Render sanitized `closed-defect.md` |
| `skills/strategy-knowledge/scripts/lib/ingest/customerDefectRecordValidator.mjs` | Fail-closed sidecar validation |
| `skills/strategy-knowledge/scripts/lib/ingest/rawCollector.mjs` | Allow validated `customer-defect-triage` input |
| `skills/strategy-knowledge/SKILL.md` | Document the new accepted source and promotion boundary |

## Interfaces Produced

```js
export const buildClosedDefectRecord = ({ snapshot, observations, ownerFeedback }) => ({})

export const evaluateKnowledgeReadiness = (record) => ({
  status: 'incomplete', // ready | incomplete | rejected
  reasons: ['missing-reusable-lesson'],
})

export const syncClosedRecord = async ({ record, outputRoot }, deps) => ({
  created: true,
  recordPath: 'issues/BCDA-10880/closures/9f184c2a/closed_defect_record.json',
})

export const syncKnowledge = async ({ issueKey, closureRevision }, deps) => ({
  rawCollected: true,
  draftCompiled: false,
  readiness: 'incomplete',
})
```

### Task 1: Build and validate complete closure records

**Files:**
- Create: `skills/customer-defect-triage/scripts/lib/closed-record.mjs`
- Create: `skills/customer-defect-triage/scripts/lib/closed-summary.mjs`
- Test: `skills/customer-defect-triage/scripts/test/closed-record.test.mjs`

**Interfaces:**
- Consumes: closed Stage 3 snapshot, Stage 2 observations, accepted owner feedback
- Produces: `buildClosedDefectRecord`, `validateClosedDefectRecord`, `renderClosedSummary`

- [ ] **Step 1: Write failing closed-record tests**

```js
it('builds one record from a closed snapshot', () => {
  const record = buildClosedDefectRecord(INPUT)
  expect(record.issueKey).toBe('BCDA-10880')
  expect(record.closureRevision).toBe(INPUT.snapshot.closureRevision)
  expect(record.jira.primaryOwnerAccountId).toBe(INPUT.snapshot.primaryOwner.accountId)
})

it('excludes unaccepted proposed ownership', () => {
  const record = buildClosedDefectRecord({ ...INPUT, proposedOwner: SHADOW_PROPOSAL })
  expect(record.lessons.acceptedOwnershipFacts).toEqual([])
})
```

Reject non-closed snapshots, missing closure revision, invalid evidence references, unsanitized secret findings, and mismatched issue keys.

- [ ] **Step 2: Run and observe red**

Run: `npx vitest run skills/customer-defect-triage/scripts/test/closed-record.test.mjs`

Expected: FAIL because closure record logic is absent.

- [ ] **Step 3: Implement pure record construction**

Reference observations by ID and include only bounded sanitized excerpts. Derive record identity from issue key, lifecycle generation, and closure revision.

- [ ] **Step 4: Run record tests**

Run: `npx vitest run skills/customer-defect-triage/scripts/test/closed-record.test.mjs`

Expected: all schema, provenance, and ownership-contamination tests pass.

- [ ] **Step 5: Commit the closure schema**

```bash
git add skills/customer-defect-triage/scripts/lib/closed-record.mjs skills/customer-defect-triage/scripts/lib/closed-summary.mjs skills/customer-defect-triage/scripts/test/closed-record.test.mjs
git commit -m "feat(customer-defects): define closed defect knowledge record"
```

### Task 2: Persist every closure and handle reopening

**Files:**
- Create: `skills/customer-defect-triage/scripts/lib/closed-inventory.mjs`
- Test: `skills/customer-defect-triage/scripts/test/closed-inventory.test.mjs`
- Modify: `skills/customer-defect-triage/scripts/lib/sync-run.mjs`

**Interfaces:**
- Produces: `syncClosedRecord`, `markClosureSuperseded`, `listIssueClosures`
- Produces event types: `knowledge.operational_synced`, `knowledge.closure_superseded`

- [ ] **Step 1: Write failing idempotency and reopening tests**

Test first closure, repeated same closure, reopening, and second closure. Expected record counts are `1, 1, 1, 2`; the first record gains a separate supersession event referencing the reopen revision.

- [ ] **Step 2: Run and observe red**

Run: `npx vitest run skills/customer-defect-triage/scripts/test/closed-inventory.test.mjs`

Expected: FAIL because inventory persistence is absent.

- [ ] **Step 3: Implement content-addressed closure directories**

Write under `issues/{issueKey}/closures/{closureRevision}/`. Never mutate the original JSON; derive current supersession status from append-only knowledge events and expose it in projections.

- [ ] **Step 4: Run inventory tests**

Run: `npx vitest run skills/customer-defect-triage/scripts/test/closed-inventory.test.mjs`

Expected: all idempotency and lifecycle-generation cases pass.

- [ ] **Step 5: Commit operational synchronization**

```bash
git add skills/customer-defect-triage/scripts/lib/closed-inventory.mjs skills/customer-defect-triage/scripts/lib/sync-run.mjs skills/customer-defect-triage/scripts/test/closed-inventory.test.mjs
git commit -m "feat(customer-defects): sync every closure to inventory"
```

### Task 3: Add deterministic knowledge readiness

**Files:**
- Create: `skills/customer-defect-triage/scripts/lib/knowledge-readiness.mjs`
- Test: `skills/customer-defect-triage/scripts/test/knowledge-readiness.test.mjs`

**Interfaces:**
- Produces: `evaluateKnowledgeReadiness(record)`

- [ ] **Step 1: Write failing admission-table tests**

Ready requires at least one of:

- Root cause supported by human evidence, resolution/changelog, or two independent sources.
- Stable workaround/fix supported by human evidence or a linked fix reference.
- Reproduction lesson with environment and confirmed evidence.
- Ownership fact backed by an accepted human review event.

Incomplete reasons use exact values:

```js
[
  'missing-reusable-lesson',
  'missing-evidence-provenance',
  'automation-only-unverified',
  'unresolved-contradiction',
  'missing-environment-context',
]
```

Rejected reasons are `secret-scan-failed`, `invalid-evidence-ref`, or `schema-invalid`.

- [ ] **Step 2: Run and observe red**

Run: `npx vitest run skills/customer-defect-triage/scripts/test/knowledge-readiness.test.mjs`

Expected: FAIL because readiness is absent.

- [ ] **Step 3: Implement the pure admission policy**

Do not call a model. Evaluate structured lessons and provenance only. Incomplete records remain valid operational knowledge.

- [ ] **Step 4: Run readiness tests**

Run: `npx vitest run skills/customer-defect-triage/scripts/test/knowledge-readiness.test.mjs`

Expected: all ready/incomplete/rejected cases pass.

- [ ] **Step 5: Commit knowledge admission**

```bash
git add skills/customer-defect-triage/scripts/lib/knowledge-readiness.mjs skills/customer-defect-triage/scripts/test/knowledge-readiness.test.mjs
git commit -m "feat(customer-defects): gate reusable closure knowledge"
```

### Task 4: Integrate validated records with strategy-knowledge

**Files:**
- Create: `skills/strategy-knowledge/scripts/lib/ingest/customerDefectRecordValidator.mjs`
- Create: `skills/strategy-knowledge/scripts/test/ingest/customerDefectRecordValidator.test.mjs`
- Modify: `skills/strategy-knowledge/scripts/lib/ingest/rawCollector.mjs`
- Modify: `skills/strategy-knowledge/scripts/test/ingest/rawCollector.test.mjs`
- Modify: `skills/strategy-knowledge/SKILL.md`
- Create: `skills/customer-defect-triage/scripts/lib/knowledge-sync.mjs`
- Test: `skills/customer-defect-triage/scripts/test/knowledge-sync.test.mjs`

**Interfaces:**
- Adds allowed source: `customer-defect-triage`
- Adds validated basename: `closed_defect_record.json`
- Produces: `syncKnowledge({ issueKey, closureRevision }, deps)`

- [ ] **Step 1: Write failing collector and sync tests**

Tests prove the collector accepts a valid closed record, refuses invalid/secret-bearing records, collects the readable Markdown summary, compiles ready records to draft, and leaves incomplete records raw-only.

- [ ] **Step 2: Run and observe red**

```bash
npx vitest run skills/strategy-knowledge/scripts/test/ingest/customerDefectRecordValidator.test.mjs skills/strategy-knowledge/scripts/test/ingest/rawCollector.test.mjs skills/customer-defect-triage/scripts/test/knowledge-sync.test.mjs
```

Expected: FAIL because the source is not allowlisted and its validator is absent.

- [ ] **Step 3: Implement fail-closed collection and readiness-aware compile**

The raw collector must validate `closed_defect_record.json` before copying either JSON or its paired `closed-defect.md`. `syncKnowledge` invokes the existing collect/compile interfaces; it never writes reviewed status.

- [ ] **Step 4: Run knowledge integration tests**

```bash
npx vitest run skills/strategy-knowledge/scripts/test/ingest/customerDefectRecordValidator.test.mjs skills/strategy-knowledge/scripts/test/ingest/rawCollector.test.mjs skills/customer-defect-triage/scripts/test/knowledge-sync.test.mjs
```

Expected: all source allowlist, validator, raw-only, and draft cases pass.

- [ ] **Step 5: Commit the knowledge adapter**

```bash
git add skills/strategy-knowledge skills/customer-defect-triage/scripts/lib/knowledge-sync.mjs skills/customer-defect-triage/scripts/test/knowledge-sync.test.mjs
git commit -m "feat(strategy-knowledge): ingest closed customer defects"
```

### Task 5: Run closure replay and close the stage gate

**Files:**
- Modify: `skills/customer-defect-triage/scripts/cli.mjs`
- Test: `skills/customer-defect-triage/scripts/test/closure-replay.test.mjs`

**Interfaces:**
- Produces CLI example: `sync-knowledge --issue BCDA-10880 --closure-revision 9f184c2a`
- Produces CLI example: `replay-closures --fixture skills/customer-defect-triage/scripts/test/fixtures/closure-timeline.json`

- [ ] **Step 1: Write a failing mixed-readiness replay test**

The fixture contains: ready root cause, incomplete closure, rejected secret-bearing closure, repeated closure, reopened issue, and reclosed issue. Assert operational/raw/draft counts and supersession state.

- [ ] **Step 2: Run and observe red**

Run: `npx vitest run skills/customer-defect-triage/scripts/test/closure-replay.test.mjs`

Expected: FAIL until CLI orchestration exists.

- [ ] **Step 3: Implement closure replay reporting**

Write `knowledge-sync-report.json`, `knowledge-sync-report.md`, and sanitized ready/incomplete examples to the Stage 5 gate directory.

- [ ] **Step 4: Commit the Stage 5 candidate**

```bash
git add skills/customer-defect-triage skills/strategy-knowledge
git commit -m "feat(customer-defects): complete closed knowledge sync gate"
```

- [ ] **Step 5: Run all Stage 5 checks on the committed candidate**

```bash
npx vitest run skills/customer-defect-triage/scripts/test/closed-record.test.mjs skills/customer-defect-triage/scripts/test/closed-inventory.test.mjs skills/customer-defect-triage/scripts/test/knowledge-readiness.test.mjs skills/customer-defect-triage/scripts/test/knowledge-sync.test.mjs skills/customer-defect-triage/scripts/test/closure-replay.test.mjs skills/strategy-knowledge/scripts/test/ingest/customerDefectRecordValidator.test.mjs skills/strategy-knowledge/scripts/test/ingest/rawCollector.test.mjs
bash skills/customer-defect-triage/scripts/run.sh replay-closures --fixture skills/customer-defect-triage/scripts/test/fixtures/closure-timeline.json --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-5"
rg -n -i "password\s*[:=]|authorization:|bearer [a-z0-9._-]+|token=[^[]" "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-5"
```

Expected: tests/replay exit `0`; `rg` exits `1` with no findings.

- [ ] **Step 6: Review and write the green gate**

```bash
bash skills/customer-defect-triage/scripts/run.sh write-gate --stage 5 --automated A1,A2,A3,A4 --eyeball E1,E2 --decision green
```

## Verification — Automated Checks (Blocking)

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Every closure has one operational record | `npx vitest run skills/customer-defect-triage/scripts/test/closed-record.test.mjs skills/customer-defect-triage/scripts/test/closed-inventory.test.mjs` | Exit 0 |
| A2 | Readiness and proposed-owner contamination controls | `npx vitest run skills/customer-defect-triage/scripts/test/knowledge-readiness.test.mjs` | Exit 0 |
| A3 | Strategy-knowledge fail-closed integration | `npx vitest run skills/customer-defect-triage/scripts/test/knowledge-sync.test.mjs skills/strategy-knowledge/scripts/test/ingest/customerDefectRecordValidator.test.mjs skills/strategy-knowledge/scripts/test/ingest/rawCollector.test.mjs` | Exit 0 |
| A4 | Closure/reopen/idempotency replay | `bash skills/customer-defect-triage/scripts/run.sh replay-closures --fixture skills/customer-defect-triage/scripts/test/fixtures/closure-timeline.json --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-5"` | Exit 0; expected operational/raw/draft counts match |

## Verification — Eyeball Checks

| # | What to look at | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Ready knowledge example | Open the ready closed-defect summary and draft | Root cause/lesson has evidence provenance, sanitized content, and draft status | `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-5/examples/ready/` |
| E2 | Incomplete and reopened examples | Open the incomplete and reopened summaries | Incomplete closure is retained with reasons; reopened closure is visibly superseded, not deleted | `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-5/examples/incomplete-and-reopened/` |

## Coverage Map

| Milestone claim | Proven by |
|---|---|
| Every closure synchronizes to operational knowledge | A1, A4 |
| Repeated closure sync is idempotent | A1, A4 |
| Only qualified lessons become drafts | A2, A3, E1, E2 |
| Reopening preserves and supersedes prior knowledge | A4, E2 |
