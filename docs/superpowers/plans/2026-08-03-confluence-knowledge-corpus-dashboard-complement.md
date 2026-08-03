# Knowledge Inventory Dashboard — First-Draft Interaction Complement

**Parent plan:** [Confluence QA Knowledge Corpus, Retrieval Evaluation, and Dashboard Implementation Plan](2026-08-03-confluence-knowledge-corpus.md)

**Review status:** Approved by the operator as the first-draft dashboard direction on 2026-08-03.

**Standalone mockup:** [Open the interactive first draft](assets/2026-08-03-knowledge-inventory-dashboard-first-draft.html)

## Purpose

This document makes the approved dashboard interactions binding for Stage 7. It complements, but does not replace, the parent plan’s data, governance, evaluation, and stage-exit contracts. The mockup uses illustrative data; implementation reads the real configured source, run queue, artifact index, evaluation outputs, and feedback event log.

## Approved information architecture

The dashboard retains these top-level destinations:

1. Overview
2. Release inventory
3. Knowledge artifacts
4. Evaluation
5. Retrieval lab
6. Feedback

The first implementation slice is **Release inventory**, centered on the config-owned `26.08` pilot release. It shows frozen release counts, processing states, representative feature rows, product-object facets—including `document`—knowledge disposition, golden status, generated artifacts, and lineage.

## Sync interaction contract

- A visible `Sync 26.08` action appears in the application header.
- The browser never accepts a root page ID or arbitrary command. It may request only a configured source/release.
- Starting sync returns a run ID and displays live stages: discovery, page mirror, attachment download, XMind conversion, classification/indexing, and terminal summary.
- Progress shows percent, item count, and bounded worker utilization: 4 page, 2 attachment, and 2 XMind workers by default.
- The control is disabled while its run is active. A second click cannot start a duplicate release run.
- A completed sync may still show a release-gate blocker. “Sync complete” means the queue reached terminal states, not that all knowledge/golden approvals passed.
- Interrupted runs expose `Resume`; partial runs expose `Retry failed`. Both reuse the durable run ID and queue.
- Refreshing/reopening the dashboard reconnects to the active or latest run instead of losing progress.
- Sync errors and XMind failures remain visible at release and artifact level with their diagnostic/remediation lineage.

## Generated-artifact preview contract

Selecting a feature shows every available derived artifact, including:

- Immutable source snapshot/page body
- Attachment metadata
- XMindMark or normalized summary
- Classification and structured facets
- Domain/operational knowledge proposal
- Cross-functional proposal when owned by `qa-plan-gap-miner`
- Normalized reference QA plan and coverage obligations when available
- Retrieval/evaluation trace and shadow-evaluation result

The preview displays exact content, artifact kind, stable artifact ID, digest, status, source version, and lineage. Markdown/plain-text rendering is escaped and path-confined. Unsupported binary content is represented by safe metadata plus a diagnostic/download-cache reference; the browser never reads arbitrary local paths.

## Approval and feedback contract

- Review always applies to one selected immutable artifact digest.
- `Approve selected` appends a digest-bound approval event; it does not directly edit Markdown or publish knowledge.
- Feedback requires free-text content and appends a digest-bound feedback event describing the selected artifact, reviewer action, timestamp, and prior event hash.
- If the artifact digest changes, previous approval becomes stale and cannot publish the new content.
- The UI shows event state: `pending`, `applied`, `rejected`, or `stale`.
- Production publication still runs through `apply-feedback`, the owning skill, index rebuild, and affected evaluation cases.
- Cross-functional approval delegates to `qa-plan-gap-miner`; the dashboard cannot bypass namespace ownership.
- Golden approval is separate from knowledge approval and requires complete obligation mapping/adjudication.

## First-draft visual behavior

- Header: sync state, latest evaluation status, and configured-release sync action.
- Release summary: inventory completeness, knowledge dispositions, retrieval evaluation, and processing funnel.
- Inventory table: feature, source shape, XMind state, product objects, knowledge disposition, and golden status.
- Detail view: metadata, generated-artifact selector, exact preview, digest-bound approve/feedback controls, and full lineage.
- Needs-attention filtering exposes unresolved conversion, classification, review, and evaluation states.
- Desktop uses table plus detail panel; narrow layouts put the selected detail before the horizontally contained table.

## Required API additions

| Endpoint | Contract |
|---|---|
| `POST /api/sync-runs` | Start one configured source/release run; reject arbitrary root/command input and duplicate active runs |
| `GET /api/sync-runs/:runId` | Return frozen manifest counts, queue stages, worker utilization, progress, failures, and terminal state |
| `POST /api/sync-runs/:runId/resume` | Resume incomplete queue items idempotently |
| `POST /api/sync-runs/:runId/retry-failed` | Retry eligible failure states without redoing completed work |
| `GET /api/artifacts/:artifactId/preview` | Return confined escaped text/metadata for one indexed artifact digest |
| `POST /api/feedback` | Append a schema-valid digest-bound approval or feedback event only |

All mutation endpoints bind to `127.0.0.1`, validate origin/content type/schema, and accept only identifiers already present in configured registries/indexes.

## Verification additions for Stage 7

Automated browser coverage must prove:

1. Clicking sync starts exactly one run and renders monotonic progress through terminal state.
2. Reload/reconnect preserves the active run and progress.
3. Duplicate-start requests are rejected while a release run is active.
4. Every indexed generated artifact can be selected and previewed without arbitrary-path access.
5. Approval is bound to the selected digest and becomes stale after a digest change.
6. Feedback is required, append-only, and visible in event history.
7. Approval/feedback never directly publishes or edits live knowledge.
8. Manifest/API/UI release and artifact counts remain equal.
9. Desktop and narrow layouts retain usable sync, preview, approval, and feedback controls.

Stage 8’s written verification report must link the final dashboard screenshots, sync run ID, preview/index parity result, approval/feedback event fixtures, and the corresponding automated test output.

