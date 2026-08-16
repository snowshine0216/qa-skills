# Customer Defect Triage — Gated Delivery Roadmap

> **Canonical authority:** [Customer Defect Triage Page Design](../../superpowers/specs/2026-08-09-customer-defect-triage-page-design.md). If a historical stage note conflicts with that approved design, the canonical design and the active contracts in this roadmap win.

**Goal:** Deliver one table-first **Customer Defect Triage** service that finds the approved Jira customer-defect population, proposes only eligible QE assignees when evidence supports a calibrated recommendation, lets a recorded operator assign and comment through a reconciled Jira mutation, and explains daily movement, proposal quality, delivery, cost, and health.

**Architecture:** Jira is authoritative for issue state, assignee, comments, changelog, and the reconstructed `processedBy`. Local state below `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/` consists of append-only writer-owned evidence and rebuildable atomic projections. Model work crosses an orchestrator-managed spawn/resume boundary; production code does not invoke a hosted model API or shell out to an agent CLI.

## Status

- Canonical design: **approved through Wayfinder #685**.
- Stage 1 v1: **historically completed**, but its six-project/open-query contract is superseded and retained only as implementation history.
- Revised Stage 1: **pending implementation and a fresh exact-`HEAD` green gate**.
- Stages 2–4 and 6–7: **contract revised; implementation must proceed strictly in order**. Stage 5 remains unchanged.
- Integration branch: `codex/customer-defect-triage`.
- Detailed execution state and revision bookkeeping are maintained in [PROGRESS.md](./PROGRESS.md).

## Strict Sequential Roadmap

| Stage | Active deliverable | Entry gate | Blocking exit evidence |
|---|---|---|---|
| 1 | Five-project, source-faithful Jira ingestion, migration/rebuild, and live reconciliation | None | Stage 1 A1–A5 and E1–E2 on exact `HEAD` |
| 2 | Provenance-aware comment consolidation plus strict model spawn/result/resume evidence | Revised Stage 1 green | Stage 2 A1–A4, E1, and real outer-orchestrator E2 |
| 3 | Lifecycle generations, four active summaries, recent-assignment overlay, journals, projections, and outboxes | Stage 2 green | Stage 3 A1–A5 and E1 |
| 4 | Reviewed eligible roster, historical Jira-derived `processedBy`, calibrated eligible-only ranking, abstention, and evaluation | Stage 3 green | Stage 4 A1–A5 and E1–E2 over the real frozen five-project evidence |
| 5 | Idempotent closed-defect knowledge synchronization | One-time full revised Stage 4 exact-`HEAD` entry preflight plus the recorded-predecessor checks below | Existing Stage 5 A1–A4 and E1–E2; [contract unchanged](./stage-5-closed-knowledge-sync.md) |
| 6 | Unauthenticated table-first service, recorded-operator Jira workflow, responsive evidence, and channel delivery | Stage 5 green | Stage 6 A1–A6 and E1–E2 |
| 7 | Hourly 24×7 orchestration, service supervision, completeness, retention, pilot, cutover, and rollback | Stage 6 green | Stage 7 A1–A5, E1, real shadow/canary/rollback evidence, and final cutover approval |

No stage may start from the old Stage 1 v1 gate. A change to a promoted stage invalidates that stage's gate and every downstream gate.

### Active Stage 5 predecessor override

Run this active entry command from repository root exactly once, immediately before the first Stage 5 task:

```bash
bash skills/customer-defect-triage/scripts/run.sh require-gate --stage 4 --exact-head --automated A1,A2,A3,A4,A5 --eyeball E1,E2 --record-predecessor "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-5/preflight/stage-4-predecessor.json"
```

Expected: exit `0`, print that the full revised Stage 4 gate is green at exact `HEAD`, and atomically create the predecessor manifest. A pre-existing manifest, path substitution, missing input, dirty bound path, or hash mismatch fails closed.

The predecessor manifest uses schema `customer-defect-triage/stage-5-predecessor/v1` and contains:

- the exact Stage 4 gate commit, which is also Stage 5's initial Git base;
- one entry for each Stage 1–4 `gate-result.json`, including its canonical path below the resolved gate root, SHA-256, exact commit, decision, approver, required automated/eyeball IDs, and prior-stage gate path/hash/commit (Stage 1 has no prior gate);
- the complete evidence closure for every required ID: logical ID, canonical path, SHA-256, schema version, and all schema-declared references; and
- repository-relative path, Git blob OID at the Stage 4 commit, and SHA-256 for the canonical specification, this README, and the Stage 1–4 contract documents.

Closure traversal is deterministic. Starting with the exact Stage 1, 2, 3, and 4 gate paths, the recorder visits every required automated/eyeball ID and recursively visits every path/reference field declared by each artifact's versioned schema. References must be canonical real paths: repository contracts are relative paths with no symlink or `..`, and gate evidence is an absolute real path below the resolved customer-defect-triage gate root. Every referenced artifact must appear exactly once with its hash; an unregistered path-like field, cycle, duplicate logical ID, orphaned required ID, out-of-root path, symlink, or incomplete prior-stage link fails closed. The Stage 4 closure therefore necessarily includes the real corpus manifest, raw pre-roster processor ledger, roster approval, adjudication manifest, frozen evaluation manifest, and verification result; Stage 1–3 use the same rule rather than an inferred prose scan.

The first Stage 5 commit must have the recorded Stage 4 commit as its direct first parent and carry these Git trailers, using the values emitted by the entry command:

```text
Customer-Defect-Triage-Stage-4-Gate: <40-character-commit>
Customer-Defect-Triage-Stage-4-Preflight-SHA256: <64-character-manifest-sha256>
```

Immediately after creating that commit, and before Stage 5 Task 1 is complete or any later task starts, seal its exact object ID in gate-writer-owned storage:

```bash
bash skills/customer-defect-triage/scripts/run.sh seal-stage-entry --stage 5 --predecessor-file "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-5/preflight/stage-4-predecessor.json" --anchor-commit HEAD --approved-by xuyin --seal-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/promotion-seals/stage-5"
```

Expected: exit `0` only when the anchor's direct first parent and trailers match the predecessor manifest and its committed diff leaves every bound Stage 1–4 contract path unchanged. The command writes one content-addressed `customer-defect-triage/stage-entry-seal/v1` record with `O_CREAT|O_EXCL`, flush-before-success semantics, and read-only gate-writer ownership. The record contains the exact Stage 4 gate commit and gate-result hash, predecessor-manifest path and SHA-256, exact Stage 5 anchor commit/tree OIDs, trailer values, approver, timestamp, and its own content hash. Its filename is that content hash. For a given stage and Stage 4 gate commit, zero or multiple seal records fail closed; deletion, overwrite, supersession, or a second seal is forbidden. Stage 5 implementation/runtime identities have no write permission to the seal directory. This protected append-only record—not the mutable branch path—fixes the independently expected Stage 5 anchor OID.

Before every later Stage 5 task, after any Stage 5 commit has advanced `HEAD`, run:

```bash
bash skills/customer-defect-triage/scripts/run.sh require-gate --stage 4 --expected-predecessor-file "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-5/preflight/stage-4-predecessor.json" --entry-seal-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/promotion-seals/stage-5" --require-anchor-ancestor-of HEAD --require-unchanged-upstream
```

Expected: the validator requires exactly one approved content-addressed seal for the manifest's Stage 4 commit, loads the expected Stage 5 anchor OID from that protected record, and verifies that exact commit object has the Stage 4 commit as its direct first parent and the matching trailers. Exit `0` is allowed only when the seal hash and fields revalidate, the manifest digest equals the sealed digest, the sealed anchor commit is a first-parent ancestor of current Stage 5 `HEAD`, all four gate links and evidence-closure entries revalidate, and every recorded contract/evidence path still exists at the same canonical path with the same bytes, blob OID where applicable, and hash. A missing/extra/changed seal, replaced manifest, amended anchor, rewritten first-parent ancestry, changed path/reference, missing artifact, dirty bound path, extra unregistered reference, or content/blob/hash drift fails closed and invalidates Stage 5 work until Stage 4 and downstream gates are regenerated in order.

These two commands supersede the historical `require-gate --stage 4` command printed inside the byte-for-byte unchanged Stage 5 plan. The shorter historical command cannot authorize work. Exact-current-`HEAD` validation is an entry-only operation; later Stage 5 tasks validate the immutable recorded predecessor rather than requiring current Stage 5 `HEAD` to equal the Stage 4 commit.

## Wayfinder #676–#685 Coverage Ledger

| Issue | Binding decision | Owning stage(s) | Blocking gates |
|---|---|---|---|
| [#676](https://github.com/xuyin_mstr/qa-skills/issues/676) | Stable Jira field IDs and normalized value shapes; broad JQL; exact escalation and untouched-unscheduled predicate after complete comment hydration | 1, 2 | Stage 1 A1, A2, A5, E1, E2; Stage 2 A1 |
| [#677](https://github.com/xuyin_mstr/qa-skills/issues/677) | Research the named 12-person universe, approve a versioned eligible subset, and reconstruct processor truth from Jira evidence | 4 | Stage 4 A1, A4, E1 |
| [#678](https://github.com/xuyin_mstr/qa-skills/issues/678) | Source scope is exactly `BCFR`, `BCED`, `BCDA`, `BCVE`, and `BCIN`; `BCEN` and `BHDE` are excluded | 1 | Stage 1 A1, A3, E1 |
| [#679](https://github.com/xuyin_mstr/qa-skills/issues/679) | Escalated-plus-unscheduled overlap is an active Escalated policy exception with no ordinary proposal/action; proposal states remain explicit | 3, 4, 6 | Stage 3 A2, A3; Stage 4 A2; Stage 6 A1, E1 |
| [#680](https://github.com/xuyin_mstr/qa-skills/issues/680) | Keep `proposedQePOC`, calibrated `proposalConfidence`, Jira-derived `processedBy`, and account-ID correctness separate | 4, 6, 7 | Stage 4 A3, A4, E1, E2; Stage 6 A1, A4; Stage 7 A3, A5 |
| [#681](https://github.com/xuyin_mstr/qa-skills/issues/681) | Orchestrator-only model execution; immutable version bundles; 0.90 acceptance with a 0.85 one-sided lower bound; exact retry/time/token/period budgets | 2, 4, 7 | Stage 2 A2–A4; Stage 4 A3, A5, E1; Stage 7 A1, A3 |
| [#682](https://github.com/xuyin_mstr/qa-skills/issues/682) | Unauthenticated internal HTTP on `0.0.0.0:4319`, honest recorded-operator attribution, and host-local persistence | 6, 7 | Stage 6 A2, A3, A5, E1, E2; Stage 7 A1, A4, A5 |
| [#683](https://github.com/xuyin_mstr/qa-skills/issues/683) | One table-first page, same-origin assign/comment and repair workflows, durable reconciliation, recent rows, and responsive behavior | 3, 6 | Stage 3 A3; Stage 6 A1–A5, E1 |
| [#684](https://github.com/xuyin_mstr/qa-skills/issues/684) | Lifecycle-based 14-day no-progress state, hourly material Teams deltas, and daily 18:00 Asia/Shanghai Teams+Feishu summary | 3, 6, 7 | Stage 3 A1, A4; Stage 6 A6; Stage 7 A1, A2 |
| [#685](https://github.com/xuyin_mstr/qa-skills/issues/685) | Independently written linked evidence streams, versioning, receipts, metrics, completeness, redaction, retention, and offline improvement | 1, 2, 3, 4, 6, 7 | Stage 1 A4, A5; Stage 2 A4 and real E2; Stage 3 A5; Stage 4 A1, A3–A5, E1–E2; Stage 6 A1, A3, A4, A6; Stage 7 A3–A5 plus real rollout evidence/E1. Unchanged Stage 5 contributes legacy knowledge provenance and redaction only; its existing gate is not blocking proof of the expanded #685 observability contract. |

## Shared Stage-Gate Contract

Each stage writes evidence under:

```text
/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-N/
```

The final `gate-result.json` is fail-closed and records the stage, decision, evaluation time, exact 40-character commit, required automated and eyeball evidence IDs, and human approver. Missing, malformed, stale-commit, incomplete, red, blocked, or unapproved evidence blocks the next stage. For the revised Stage 1, `HEAD` must exactly equal the commit named by fresh A1–A5 evidence and E1–E2 approvals; the former v1 gate cannot be grandfathered or accepted as an ancestor.

Stage code is committed before final evidence capture. Every projection/report records the journal high-water marks and version bundle used to produce it. An incomplete run cannot replace the last-known-good projection or enter headline accuracy/calibration metrics.

## Binding Cross-Stage Contracts

### Source and lifecycle

- The source predicate and normalized Jira shapes are owned by Stage 1 and versioned. Status logic uses `status.statusCategory.key`, identity uses Jira account ID, and the unscheduled branch fails closed without an approved active support-account allowlist.
- Stage 3 derives continuous `lifecycleGeneration` intervals and `lastMeaningfulProgressAt`; scheduler fetches, cosmetic updates, notification delivery, and unchanged model reruns never reset the 14-day clock.
- The active strip contains exactly **Escalated**, **Unscheduled · AI proposed**, **Unscheduled · Needs human review**, and **No progress ≥14 days**. The last summary is cross-cutting.

### Proposal and outcome accuracy

- Stage 4 freezes human-reviewed historical customer-defect evidence and derives `processedBy` from Jira under a versioned reducer. The sparse historical `QA Owner` field is not ground truth.
- Ranking considers only account IDs in the final approved issue-eligible roster and uses sanitized issue/domain/similar-case evidence. Raw ranking scores are not probabilities; acceptance uses calibrated confidence plus the statistical lower-bound gate.
- Abstentions, pending/conflicting processor outcomes, coverage, overrides, sample sizes, and version cohorts remain visible. Reviewed Stage 6/7 outcomes may improve later offline prompt/rule/calibration versions; production never self-trains online.

### Service, mutation, and delivery

- Stage 6 serves a routable unauthenticated page. **Recorded operator** is a constrained self-selected label, not authentication, authorization, assignee eligibility, or `processedBy` evidence.
- Jira assignment and structured comment are separate writes behind a durable per-issue command, lease/fence, reread reconciliation, at-most-once comment marker, and explicit terminal-partial recovery workflow.
- Hourly Teams cards contain only material deltas. Teams and Feishu independently deliver the daily `00:00–18:00` Asia/Shanghai story every calendar day and record per-action inclusion receipts; missed and post-18:00 actions carry forward until that channel succeeds.

### Evidence, privacy, and retention

- `trace.jsonl`, `cost_events.jsonl`, writer-owned domain journals, immutable run reports, mutation receipts, and delivery receipts are linked but independently written. No stream proves its own completeness.
- Allowlist-first recursive redaction happens before persistence. Observability exports exclude raw Jira/customer text, ServiceNow case identifiers, credentials, headers/cookies/query secrets, and model reasoning.
- Detailed sanitized trace/cost/prompt/output artifacts retain for 90 days; proposal/outcome/override/processor/Jira evidence retains for 400 days after lifecycle closure; aggregate/version/calibration/deletion records retain for 24 months; unresolved evidence is held until resolved.

## Global Delivery Constraints

- TDD is mandatory when the task-level implementation plans are written: observe red, implement the minimum, then observe green.
- Pure reducers are separated from Jira, filesystem, model-dispatch, notification, and clock boundaries.
- Use native `fetch` and the repository's shared env/output/Jira/Teams/Feishu libraries; do not duplicate clients or pass secrets as CLI arguments.
- Jenkins is the scheduler; `launchd` supervises `serve`. Do not add GitHub Actions or an in-process timer.
- Do not auto-merge protected branches, persist live unsanitized Jira payloads, invent missing token/cost values, or silently pool behaviorally different version bundles.

## Out of Scope

- `BCEN`, `BHDE`, a separate issue workspace/modal, a Teams tab, wildcard CORS, application authentication, TLS termination, and source-IP allowlisting.
- Assigning outside the approved eligible roster, automatic assignment below the confidence gate, or treating display-name equality as identity.
- Online learning, automatic prompt/rule changes from unreviewed events, multi-replica hosting, or replacing Jira as source of truth.
- Stage 8 remains a separately designed post-rollout idea and is not part of the approved Stage 1–7 rollout contract.
