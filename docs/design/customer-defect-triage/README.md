# Customer Defect Triage — Gated Delivery Roadmap

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement one stage plan at a time. Do not start Stage N+1 until Stage N has a commit-bound `gate-result.json` whose `decision` is `green`.

**Goal:** Build a schedulable `customer-defect-triage` skill that fetches complete Jira evidence, consolidates human and automated comments, tracks customer-defect lifecycle state, evaluates proposed ownership safely, sends lifecycle-split Teams notifications, and synchronizes closed defects into a governed knowledge inventory.

**Architecture:** Jira remains the source of truth for issue fields and the current assignee. The skill maintains an append-only operational event store and derives immutable issue snapshots, notification outbox entries, and closed-defect knowledge records. AI may extract evidence and propose an alternate owner, but deterministic reducers, human precedence rules, offline evaluation gates, and knowledge-admission validation control every externally visible decision.

**Tech Stack:** Node.js 22+ ESM, native `fetch`, Vitest, Bash entrypoints, existing `lib/env.mjs`, `lib/output.mjs`, `lib/jira/client.mjs`, `lib/teams/client.mjs`, native `node:http`, Jira Cloud REST API v3, Jenkins scheduling, and `strategy-knowledge` ingestion.

## Status

- Design package: **approved for staged execution; Stage 8 remains outline-only**
- Implementation: **Stage 1 green and closed; Stage 2 ready but not started**
- Integration branch: `codex/customer-defect-triage`
- Stage 1 delivery: [PR #613](https://github.com/xuyin_mstr/qa-skills/pull/613), squashed as `af18544f411d77ad61a18bac9718065cbcda1e3b`
- Detailed execution status: [PROGRESS.md](./PROGRESS.md)
- Gate policy: **strictly sequential and fail closed**

## User Feedback Disposition

| # | User requirement | Binding design decision | Stage |
|---|---|---|---|
| 1 | Fetch the correct data | Fetch Jira fields, all comment pages, and changelog pages; resolve required custom fields by exact catalog name while keeping separate type-qualified JQL references; compare normalized output with live Jira and sanitized golden fixtures before any classifier is added. | [Stage 1](./stage-1-data-fidelity.md) |
| 2 | Sync closed defects to knowledge inventory | Every transition into Jira's Done status category creates or updates an idempotent operational knowledge record. Evidence-qualified records additionally enter `strategy-knowledge` as drafts. | [Stage 5](./stage-5-closed-knowledge-sync.md) |
| 3 | Use assignee as main owner; test proposed owner first | `jira.assignee` is always `primaryOwner`. `proposedOwner` is shadow-only until an offline, human-reviewed evaluation passes the rollout thresholds. It never automatically reassigns Jira in v1. | [Stage 4](./stage-4-owner-shadow-evaluation.md) |
| 4 | Consolidate contradictory automated and human comments | Preserve every observation with author kind, time, environment, and evidence reference. Human observations cannot be erased by automated comments; disagreement produces an explicit conflict or environment-specific result. | [Stage 2](./stage-2-comment-consolidation.md) |
| 5 | Run on a schedule | Expose one idempotent `run-once` command and configure Jenkins cron in `Asia/Shanghai`; concurrent runs fail safely through an execution lease. | [Stage 7](./stage-7-scheduling-pilot-cutover.md) |
| 6 | Split unprocessed, processing, and closed notifications | Derive exactly one lifecycle partition per issue and create three independent outbox streams/cards. Closed notifications are transition-based and sent once per closure revision. | [Stage 3](./stage-3-lifecycle-notification-partitions.md), [Stage 6](./stage-6-teams-review-server.md) |
| 7 | Reproduce unprocessed issues and investigate support follow-ups | Add a post-rollout stage that reacts to new support/human comments, reopens investigation when evidence changes, attempts safe reproduction for unprocessed issues, posts evidence-backed Jira progress comments, and emits investigation/progress notifications. Detailed behavior will be designed with the user after the core rollout. | Stage 8 — plan deferred |

## Execution Order

| Stage | Deliverable | Green-light dependency | Plan |
|---|---|---|---|
| 1 | Complete, sanitized, source-faithful Jira ingestion | None | [Data fidelity](./stage-1-data-fidelity.md) |
| 2 | Provenance-aware comment consolidation and triage evidence | Stage 1 green | [Comment consolidation](./stage-2-comment-consolidation.md) |
| 3 | Durable lifecycle registry and three notification partitions | Stage 2 green | [Lifecycle and partitions](./stage-3-lifecycle-notification-partitions.md) |
| 4 | Assignee-first ownership plus proposed-owner shadow evaluation | Stage 3 green | [Owner evaluation](./stage-4-owner-shadow-evaluation.md) |
| 5 | Idempotent closed-defect knowledge synchronization | Stage 4 green | [Closed knowledge sync](./stage-5-closed-knowledge-sync.md) |
| 6 | Teams delivery, audit dashboard, and authenticated review API | Stage 5 green | [Teams and server](./stage-6-teams-review-server.md) |
| 7 | Scheduled shadow pilot, rollout decision, and controlled cutover | Stage 6 green | [Scheduling and cutover](./stage-7-scheduling-pilot-cutover.md) |
| 8 | Support-follow-up investigation, safe reproduction, Jira progress comments, and investigation notifications | Stage 7 green | Detailed plan intentionally deferred pending design discussion |

## Stage 8 — Follow-up Reproduction and Investigation (Outline Only)

Stage 8 extends the stable Stage 1–7 system after production rollout. Its detailed plan is intentionally not written yet.

The future design discussion will cover:

- Detect a new human/support comment and determine whether it changes reproduction, information, ownership, or investigation state.
- For an unprocessed issue, attempt reproduction when the available environment, version, objects, data, and authorization make that safe.
- Continue investigation from the newest evidence without discarding earlier human or automated observations.
- Post a Jira comment only when there is concrete progress, a reproducible result, a confirmed blocker, or a precise information request.
- Notify Teams when investigation starts, reproduction succeeds or fails with evidence, progress is posted, the investigation becomes blocked, or human follow-up is required.
- Prevent comment/notification loops when the skill observes its own Jira comment.
- Require explicit safety boundaries for customer environments, credentials, destructive reproduction steps, and rate limits.

Stage 8 must not weaken the existing rule that human evidence cannot be erased by automation. Its eventual entry gate is Stage 7 green.

## Strict Stage-Gate Protocol

Each stage writes an evidence directory under:

```text
${QA_SKILLS_HOME:-$HOME/.qa-skills}/output/customer-defect-triage/gates/stage-N/
```

The last task in every stage writes `gate-result.json` with this stable shape:

```json
{
  "schemaVersion": 1,
  "stage": 1,
  "decision": "green",
  "evaluatedAt": "2026-08-03T00:00:00.000Z",
  "commit": "40-character-git-sha",
  "automatedChecks": [
    { "id": "A1", "status": "pass", "evidence": "automated/A1.txt" }
  ],
  "eyeballChecks": [
    { "id": "E1", "status": "approved", "evidence": "eyeball/E1.md" }
  ],
  "approvedBy": "human-reviewer-account"
}
```

Rules:

1. `red`, `blocked`, missing, malformed, stale-commit, or unapproved gate results all block the next stage.
2. The gate result must name the exact commit being promoted.
3. Automated evidence is captured before human review.
4. Human approval is recorded only after the plan's eyeball artifacts have been inspected.
5. A later change to a green stage invalidates its gate and every downstream gate.
6. Each stage closes through the repository's `stage-done` workflow.
7. Stage code is committed before final verification; `write-gate` captures `HEAD` and refuses relevant uncommitted changes, so evidence and approval name the tested commit.

The reusable preflight command introduced in Stage 1 is:

```bash
bash skills/customer-defect-triage/scripts/run.sh require-gate --stage 1
```

It exits `0` only when the preceding gate exists, is green, names `HEAD` or an ancestor explicitly accepted by the stage plan, and includes all required evidence IDs.

## Binding Domain Model

### Source ownership

```js
const ownership = {
  primaryOwner: issue.fields.assignee,
  proposedOwner: null,
  proposedOwnerMode: 'disabled', // disabled | shadow | display-approved
}
```

- Jira assignee is the primary owner shown in every operational view.
- Proposed owner is a separate recommendation with confidence and evidence.
- Proposed owner never overwrites `primaryOwner`.
- Jira assignment mutation is outside v1 scope.

### Comment evidence

```js
const observation = {
  id: 'BCDA-10880:comment:12345:reproduction:0',
  issueKey: 'BCDA-10880',
  sourceType: 'jira-comment',
  authorKind: 'human', // human | automation | integration | unknown
  authorAccountId: 'opaque-account-id',
  createdAt: '2026-08-01T10:20:30.000Z',
  environment: 'customer | qa | local | unknown',
  outcome: 'confirmed',
  evidenceRef: { commentId: '12345' },
  sanitizedTextHash: 'sha256-hex'
}
```

Comments are processed chronologically and never flattened into a lossy latest-comment value. The reducer applies these rules:

1. A human-confirmed reproduction remains a confirmed observation even if automation later cannot access the environment.
2. Automated `not_reproduced` cannot negate human `confirmed`; the derived state becomes `conflicting` or `environment_specific` according to environment evidence.
3. Automated `environment_blocked` records a blocker, not a negative reproduction.
4. A later human correction supersedes an earlier human conclusion only in derived state; both observations remain in history.
5. Integration-authored comments are not assumed to be human unless their external provenance identifies a human author.

### Lifecycle partitions

Every current issue belongs to exactly one notification partition:

| Partition | Exact rule | Notification behavior |
|---|---|---|
| `unprocessed` | Jira is not Done and the current Jira revision lacks a completed consolidation/triage decision | New or materially changed items only |
| `processing` | Jira is not Done and the current revision has completed consolidation/triage | New entry or material state change only |
| `closed` | Jira `status.statusCategory.key === "done"` | Once per distinct closure revision; reopening permits a later new closure event |

The initial historical backfill populates state and knowledge without flooding Teams. Backfill closure notifications require the explicit `--notify-backfill-closed` flag.

### Material notification changes

Notification fingerprints include only:

- lifecycle partition
- Jira status and resolution
- priority
- primary assignee account ID
- reproduction and information states
- ownership-review state
- closure revision

Cosmetic summary edits, comment formatting, fetch timestamps, or a repeated scheduler run do not generate notification events.

### Source synchronization

An open-only query is insufficient because it cannot observe closure. Every scheduled run therefore combines:

1. Current open issues in the customer-defect release scope.
2. Customer defects updated since the saved watermark minus a two-hour overlap, including Done issues.
3. Direct refresh of every previously tracked non-closed issue key.

The overlap prevents timestamp-boundary loss; content-addressed events remove repeated results. The cursor advances after source records and domain events are durable, not after Teams delivery, because delivery has its own outbox.

### Knowledge synchronization

All closed defects enter the operational inventory. Reusable strategy knowledge has a stronger gate:

| Layer | Admission | Purpose |
|---|---|---|
| Closed-defect operational inventory | Every sanitized closure transition | Complete audit/history and later reprocessing |
| `strategy-knowledge` raw inventory | Every validated closed record | Searchable source material with provenance |
| `strategy-knowledge` draft article | Confirmed root cause, stable workaround/fix, reusable ownership fact, or verified reproduction lesson | Reusable future QA reasoning |
| Reviewed knowledge | Existing human promotion workflow | Trusted knowledge source |

Reopened issues mark the prior closure record `supersededByReopen`; they do not delete history.

## Proposed-Owner Evaluation Gate

Proposed ownership remains shadow-only until the Stage 4 evaluation satisfies every condition:

- At least 100 closed or human-adjudicated historical customer defects.
- At least 10 reviewed samples for every team included in the rollout report.
- At least 85% exact-person correctness against human-adjudicated ground truth.
- At least 90% correct owning-team classification.
- No more than 5% high-confidence incorrect person recommendations.
- 100% rejection of names outside the active eligible-owner catalog.
- Results reported separately by team, project, confidence band, and abstention.

Agreement with the current Jira assignee is reported but is not treated as perfect ground truth; mismatches require human adjudication. Failure keeps the feature in shadow mode and does not block the rest of the skill from using Jira assignee as primary owner.

## Security and Privacy Boundary

- Redact credential blocks, passwords, tokens, cookies, authorization headers, signed URL parameters, and connection strings before persistence or LLM use.
- Never store unsanitized Jira descriptions or comment bodies outside Jira.
- Never accept a Teams webhook as a positional CLI argument.
- Load credentials only through `lib/env.mjs`.
- Bind the review server to `127.0.0.1` by default.
- Require bearer authentication for every mutation endpoint.
- Store Jira account IDs for identity; display names are presentation fields.

## Decisions Likely to Change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Operational state | Append-only event files plus atomic projections under `QA_SKILLS_HOME` | Reuse qanalyst database | Medium; a functional store interface isolates migration |
| Scheduled model runtime | OpenAI-compatible structured endpoint configured through environment | Agent-only/manual consolidation or qanalyst runtime coupling | Medium; `model-client.mjs` isolates the provider |
| Primary owner | Jira assignee | AI-proposed individual | Low; enforced as a presentation/domain invariant |
| Proposed-owner threshold | 85% person, 90% team, 100+ reviewed cases | Immediate rollout or raw assignee agreement | Low; thresholds live in versioned evaluation policy |
| Comment conflict policy | Preserve observations; human evidence cannot be negated by automation | Latest comment wins | High; downstream state and knowledge depend on provenance |
| Closure knowledge | Sync all closures operationally; promote only evidence-qualified lessons | Drop incomplete closures or auto-promote everything | Medium |
| Notification topology | Three logical streams with independently configurable Teams endpoints | One mixed daily card | Medium |
| Scheduler | Jenkins cron, one idempotent `run-once` | GitHub Actions or in-process timer | Low |

## Global Constraints

- TDD is mandatory: failing test, observed red, minimal implementation, observed green, refactor.
- Functions are pure by default; Jira, filesystem, Teams, clock, and model calls stay at explicit I/O edges.
- Do not mutate function inputs or use shared mutable module state.
- Modules target fewer than 200 lines; functions remain below 50 lines.
- Use native `fetch`; do not add Axios.
- Reuse `lib/env.mjs`, `lib/output.mjs`, `lib/jira/client.mjs`, and `lib/teams/client.mjs`.
- Use Jenkins for scheduled execution; do not add GitHub Actions.
- Never commit secrets, live Jira payloads, or unsanitized customer content.
- Preserve unrelated user changes in the qanalyst repository; the selected architecture does not require modifying qanalyst.

## Out of Scope

- Automatically changing Jira assignees.
- Treating Gamma AI or any automated commenter as authoritative by default.
- Replacing Jira as the issue source of truth.
- Fine-tuning a custom ownership model.
- Multi-replica or multi-region server hosting.
- Disabling the qanalyst notifier before Stage 7 cutover approval.
- Writing knowledge directly to reviewed status.

## Core Rollout Completion Criteria

The Stage 1–7 core rollout is complete only when:

1. Stages 1–7 all have green gate records tied to promoted commits.
2. Two consecutive scheduled shadow runs complete without duplicate outbox entries or missing changed issues.
3. The proposed-owner evaluation has a recorded disposition: `display-approved` or `shadow-retained`.
4. Closed defects create idempotent inventory records and qualified knowledge drafts.
5. The three Teams streams pass dry-run rendering and controlled live delivery.
6. Production cutover records who approved disabling the legacy notifier and how to roll back.

Stage 8 is a separately designed post-rollout extension and is not required to declare the Stage 1–7 core notifier operational.
