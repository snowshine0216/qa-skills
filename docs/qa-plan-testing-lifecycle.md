# QA Planning to Browser Testing: Start Here

> **Retired 2026-10-29 ([ADR 0051](adr/0051-retire-qpo-qbt-skills.md)).** The three skills this guide describes were removed. It is kept as history; links into `skills/qa-plan-orchestrator`, `skills/qa-plan-gap-miner` and `skills/qa-browser-test` resolve at tag `pre-qpo-qbt-retirement`.

**Audience:** QA engineers running a feature from source evidence through browser evidence.
**Purpose:** choose the owning skill, preserve the correct artifact identity, and recover safely.
**Evidence as of:** 2026-07-24 (Asia/Shanghai). Sources: the three skill interfaces, their CLI references, [ADR 0027](adr/0027-qa-browser-test-canonical-sharded-run-artifacts.md), and the approved [documentation-refresh design](superpowers/specs/2026-07-24-qa-skills-documentation-refresh-design.md).

## Mental Model

The lifecycle has three complementary owners:

| Skill | Owns | Handoff artifact |
|---|---|---|
| [`qa-plan-orchestrator`](../skills/qa-plan-orchestrator/SKILL.md) | Evidence-led creation or refinement of the canonical source QA plan. | `output/qa-plan-orchestrator/<ISSUE_KEY>/qa_plan_final.md`, plus `qa_execution_contract.json` when emitted and `objects_to_create.json` when fixtures are required. |
| [`qa-plan-gap-miner`](../skills/qa-plan-gap-miner/SKILL.md) | Comparison of plans or extraction of reusable cross-functional gap knowledge from a plan and defects. | `plan_vs_plan_report.md`, or draft `gap_findings.json` and draft cross-functional articles. |
| [`qa-browser-test`](../skills/qa-browser-test/SKILL.md) | Approval-gated, provisioned, resumable browser execution of a supplied plan. | Frozen `coverage_execution_manifest.json`, canonical run state, durable result evidence, and feedback results. |

The normal direction is **evidence → source plan → frozen execution identity → approved browser run → durable results → reviewed learning**. A gap finding can feed a later plan, but it does not silently rewrite a plan or publish knowledge: automation drafts cross-functional knowledge and a human reviewer decides whether it is published.

## Which Skill Should I Run?

| Need | Choose | Why | Command |
|---|---|---|---|
| Create a QA plan for a new issue | `qa-plan-orchestrator` | It gathers source evidence, resolves coverage, drafts, audits, and promotes the canonical plan. | `bash skills/qa-plan-orchestrator/scripts/run.sh <ISSUE_KEY>` |
| Improve an accepted plan after new evidence or a deliberate human edit | `qa-plan-orchestrator --refine` | It diffs the current final plan against new evidence; it is not a browser-run repair tool. | `bash skills/qa-plan-orchestrator/scripts/run.sh --refine <ISSUE_KEY>` |
| Compare candidate plan A against reference plan B | `qa-plan-gap-miner --compare-plans` | It reports missing or partial coverage without changing either plan. | `bash skills/qa-plan-gap-miner/scripts/run.sh --compare-plans <plan_a> <plan_b>` |
| Learn from escaped defects | `qa-plan-gap-miner` | It mines gap findings and drafts cross-functional articles for reviewer disposition. | `bash skills/qa-plan-gap-miner/scripts/run.sh <ISSUE_KEY>` |
| Continue an interrupted planner run | `qa-plan-orchestrator --resume` | It resumes completed planner phases from its own `task.json`. | `bash skills/qa-plan-orchestrator/scripts/run.sh <ISSUE_KEY> --resume` |
| Continue an interrupted browser run with unchanged identity | `qa-browser-test --resume` | It resumes the run’s documented manifest loop and mutable execution state. | `bash skills/qa-browser-test/scripts/run.sh --resume <RUN_ID>` |
| Replace the source scope or frozen execution identity | Stop the current browser run, then create a new run | Regeneration is a new identity, never an in-place repair. | Run the appropriate planner command, then start `qa-browser-test` with the new plan. |

Every production run is a manifest loop. At each `SPAWN_MANIFEST:` signal, forward each manifest entry’s task unchanged, verify its declared output exists, and resume the same owning skill until it emits no further manifest.

## Happy Path

1. Create the source plan.

   ```bash
   bash skills/qa-plan-orchestrator/scripts/run.sh BCIN-1234
   ```

   Read and accept `output/qa-plan-orchestrator/BCIN-1234/qa_plan_final.md`. When the risk machinery emits it, retain the adjacent `qa_execution_contract.json`; it is a machine-owned v3 sidecar, not editable plan prose.

2. Optionally compare coverage or mine escaped-defect knowledge before execution.

   ```bash
   bash skills/qa-plan-gap-miner/scripts/run.sh --compare-plans \
     output/qa-plan-orchestrator/BCIN-1234/qa_plan_final.md \
     path/to/reference-plan.md
   ```

   Treat the output as evidence for a conscious refine/new-plan decision. For defect mining, let the reviewer dispose of drafted knowledge before treating it as reusable guidance.

3. Start browser execution with environment-backed credentials (never place passwords in commands, plans, or run artifacts).

   ```bash
   QA_LIBRARY_DEFAULT_URL=https://qa.example/MicroStrategyLibrary \
   QA_LIBRARY_DEFAULT_USER=qa-user \
   bash skills/qa-browser-test/scripts/run.sh \
     --qa-plan output/qa-plan-orchestrator/BCIN-1234/qa_plan_final.md
   ```

   Supply the real user/password through the documented `QA_<ROLE>_<SLOT>_*` environment variables. Complete the plan/review/approval gates before object creation or browser dispatch.

4. For a v2 legacy run that needs mutable-state migration, migrate once and preserve the verified archive.

   ```bash
   bash skills/qa-browser-test/scripts/run.sh migrate-run-artifacts \
     output/qa-browser-test/BCIN-1234
   ```

   The migration is idempotent and fail-closed; it takes a literal run directory and has no `--force` option.

5. After approval, use the bounded batch lifecycle rather than editing progress or results by hand.

   ```bash
   bash skills/qa-browser-test/scripts/run.sh ensure-lanes-authed output/qa-browser-test/BCIN-1234
   bash skills/qa-browser-test/scripts/run.sh prep-batch output/qa-browser-test/BCIN-1234
   bash skills/qa-browser-test/scripts/run.sh dispatch-batch output/qa-browser-test/BCIN-1234
   bash skills/qa-browser-test/scripts/run.sh commit-batch output/qa-browser-test/BCIN-1234
   ```

   `prep-batch` spends no attempt; `dispatch-batch` validates the complete batch before booking events; `commit-batch` records each typed outcome independently and can be retried after a missing or invalid result is repaired.

## Artifact Boundaries

Do not confuse these artifacts. Their ownership, mutability, and meaning are deliberately different.

| Artifact | Owner and boundary | Mutability rule |
|---|---|---|
| **Source plan** (`qa_plan_final.md`) | Planner-owned human-readable scope and checks. It is the browser run’s input, not browser state. | Refine only for new source evidence or a real scope/gap decision. Never edit it to repair execution instructions. |
| **Frozen execution contract** (`qa_execution_contract.json` or `coverage_execution_manifest.json`) | Machine-owned translation of accepted scope to execution units. v2/v3 consumers fail closed on invalid or digest-mismatched identity. | Immutable once the browser run is approved. A source/manifest identity change stops the run and requires a new run identifier. |
| **Progress projection** (`test_progress/`) | Browser-run state: canonical `manifest.json`, header, shards, and derived snapshots. v3 may project directly from units instead. | Rewritten only by the browser-test orchestration and bounded shard-review loop; never hand-edit shards, events, or status summaries. |
| **Object manifest** (`objects_to_create/`) | Browser-run fixture/object snapshot, separate from planner fixture intent. | Promote or migrate atomically through browser-test; component readiness gates execution. |
| **Attempts and result evidence** (`batches/`, `scenarios/<id>/`, results, events) | Isolated per-attempt scratch and committed typed outcomes. | A result becomes run state only through `commit-batch` or the documented stage commit path; do not copy results between identities. |
| **Learned knowledge** (`gap_findings.json`, draft XF articles, feedback results) | Gap-miner or browser feedback evidence for a future plan. | Drafts require human review before publication; knowledge informs future planning and does not mutate a frozen run. |

For v2 canonical stores, `derived/test_progress.<sha256>.md` and `derived/objects_to_create.<sha256>.json` are immutable content-addressed snapshots. Approval consumes the exact snapshot digest it reviewed, not the mutable root directory.

## Resume, Repair, or Regenerate?

**Resume** when source-plan bytes, frozen-manifest digest/content hash, ordered IDs, unit/check mappings, dependencies, and fixture bindings all match the recorded identity; only an interrupted documented stage or resolvable prerequisite remains. Resume with `--resume`, repeat the manifest loop, and use only the owning workflow’s checkpoint commands.

**Repair in place** only when the repair affects mutable, named browser-run scope and the identity remains unchanged: for example, a sharded review requests a bounded rewrite of named units, a missing environment slot becomes available, or an existing migration needs its documented verification. A repair must produce a fresh review/approval snapshot before execution if approval-affecting artifacts changed.

**Regenerate or refine** only when product scope changed, a plan comparison or defect-mining finding proves a real scenario gap, the frozen identity is wrong, or a required platform coordinate is absent. Stop the old browser run first; create a new source plan/run identity instead of changing a frozen manifest in place.

**HALT** rather than choosing an escape hatch when an invariant, approval, migration, authentication, or digest check fails. `--allow-stale`, `--skip-confirm`, force-prep, baseline refresh, and manual state edits are not the normal recovery path; use them only under their owning workflow’s narrowly documented authority and record the risk.

## BCIN-8194 Worked Recovery Example

BCIN-8194 is an identity-preservation case. Its accepted source plan has **107 scenarios** and the frozen v2 manifest has **305 execution units** (283 browser, 22 unsupported). The reviewed evidence places it before browser execution: it has pending browser units and no durable result or attempt files. That is not evidence to expand scenarios.

Current approved snapshot: **617 checks** across **14 shard files**, with digest-bound approval and execution paused before Stages 5 and 6. The 617 checks comprise 147 iteration checks and 470 acceptance checks; zero result files were observed. Historic pre-regeneration snapshot only: **147 checks** across **nine shard files**. Do not combine historic counts with the current run or treat the later regeneration as a repaired result state.

Before resume, validate the evidence-critical divergence: the browser-run input differs from the accepted source plan by five `Workstation-*` → `Webstation-*`/browser-SPA substitutions. The browser input labels them `Operator substitution`; that is a recorded artifact claim, not proof that scope was intentionally approved. Confirm the operator still intends the substitutions, record that decision, and preserve the frozen manifest identity unless a halt condition applies.

1. Make a recoverable copy/snapshot and record the current repository revision, dirty state, timestamps, hashes, ordered IDs, mappings, dependencies, fixture bindings, and `content_hash`. Do not hand-edit `task.json`, manifests, shards, or events.
2. Resume only from `/Users/xuyin/Documents/Repository/qa-skills`, after confirming its ADR 0027 migration and sharded planner/review support. The documentation worktree is evidence, not authority for that separate resume repository.
3. Verify the migration record says the progress and object artifacts are verified/already migrated. Resolve the downlevel server, privilege-specific and two-recipient users, Mailpit assertions, and the operator-substituted Webstation URL through environment-backed configuration. The recorded substitution is an artifact claim; the operator must still confirm it is intended.
4. Run:

   ```bash
   cd /Users/xuyin/Documents/Repository/qa-skills
   bash skills/qa-browser-test/scripts/run.sh --resume BCIN-8194
   ```

   After every emitted manifest, ensure every target and output remains under that repository’s BCIN-8194 directory. Stage 3 should recognize migrated shards; Stage 4 should issue fresh shard/header review; only named scopes may be rewritten; Stage 4.5 must issue a new immutable approval snapshot.
5. Before every dispatch, compare the manifest hashes/content hash, ordered IDs, mappings, dependency edges, fixture bindings, and check definitions with the snapshot. Count equality is insufficient. Require zero setup placeholders, resolvable environment slots, clean structural validation, and passing review before approval, objects, or execution.

Halt BCIN-8194 on an unreadable manifest, unknown layout, archive conflict, digest drift, stale or historical-worktree path, missing credential variable, unresolved environment slot, migration/integrity failure, identity change, exhausted rewrite attempts, unresolved placeholders, stale-approval rejection without a new snapshot, unexpected current benchmark/test regression, or any proposed dispatch before review and approval complete. If any source scope or frozen identity must change, stop BCIN-8194 and create a new run; do not regenerate its source plan merely to fix browser instructions. Reducing the locked 617-check volume is also a new browser-run decision from the same source plan, not source-plan regeneration unless scope changed.

## Common Failure States

| State | Meaning | Safe next action |
|---|---|---|
| **HALT** | A safety invariant, identity check, or authentication precondition failed. | Preserve evidence; fix the prerequisite or create a new run if identity changed. |
| **BLOCKED** | A required fixture, dependency, environment capability, or human decision is absent. | Record the named blocker and resolve it without editing frozen artifacts. |
| **STALE** | An approval, digest, result, or input predates relevant changes. | Produce the required fresh review/approval snapshot; do not reuse stale approval. |
| **RED · known** | A documented benchmark quality failure reproduced against its protected baseline. | Preserve the result and pursue its stated owner/next action; do not relax the baseline. |
| **RED · unexpected** | A current failure is outside a documented red gate. | Stop completion, capture evidence, and investigate before trusting downstream artifacts. |
| **UNKNOWN** | Evidence is missing, malformed, or contradictory. | Do not call it green; repair the evidence-producing step or classify the prerequisite as blocked. |

## Further Reading

- [qa-plan-orchestrator overview](../skills/qa-plan-orchestrator/docs/qa-plan-orchestrator-workflow.html) and [coverage-to-final-plan zoom-in](../skills/qa-plan-orchestrator/docs/coverage-to-final-plan.html)
- [qa-plan-gap-miner overview](../skills/qa-plan-gap-miner/docs/workflow-diagram.html) and [learning-loop zoom-in](../skills/qa-plan-gap-miner/docs/learning-loop.html)
- [qa-browser-test overview](../skills/qa-browser-test/docs/workflow-diagram.html) and [execution-and-recovery zoom-in](../skills/qa-browser-test/docs/execution-and-recovery.html)
- [Orchestrator benchmark operator manual](../skills/qa-plan-orchestrator/docs/BENCHMARKS.md) and [benchmark map](../skills/qa-plan-orchestrator/docs/benchmark-map.html)
- [Recent QA skill enhancements](recent-qa-skill-enhancements.html)
