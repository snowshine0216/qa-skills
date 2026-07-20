# QA Plan Orchestrator Drift Remediation Plan

**Date:** 2026-07-19  
**Status:** Completed (2026-07-21) — see `verification.md` for the closing gate run  
**Scope:** Documentation, ADR, context, test-harness, and operator-message drift in `qa-plan-orchestrator`  
**Out of scope:** Production-module decomposition; behavioral feature work; live credential-dependent canaries

## Objective

Restore one coherent, testable contract for `qa-plan-orchestrator` by making its tests hermetic, reconciling active documentation with accepted ADR decisions and implementation, and adding recurrence guards. The completed work must restore both root and skill-local quality gates without changing phase behavior, output formats, CLI semantics, or evidence trust boundaries.

The separate module-decomposition plan at
`docs/2026-07-19-qa-plan-orchestrator-module-decomposition/plan.md` starts only after this plan is complete.

## Problem Statement

The current implementation substantially follows ADRs 0021, 0025, and 0026, but the repository presents conflicting views of that behavior:

- Tests read gitignored `knowledge/_catalog.json` and mutable `output/qa-plan-orchestrator/*` artifacts.
- `CONTEXT.md` still describes Phase-4.5 reindexing, newest-first sibling retrieval, and the deleted script/CDP UX probe.
- `SKILL.md` contains both the current capability-fetch design and an obsolete statement that the lane cannot ground evidence.
- ADR 0021 retains an obsolete unstamped-task env fallback; ADR 0025 calls a default-on lane opt-in/inert.
- Runtime comments and a remediation message still use pre-amendment terminology.
- Skill frontmatter and docs governance do not satisfy repository policy.
- The package-local test command and the root test command resolve paths differently.

This is primarily an authority and reproducibility failure. The remediation should not opportunistically redesign runtime behavior.

## Authority Model

Use this precedence when resolving contradictions:

1. The latest accepted ADR amendment defines the architectural decision.
2. Executable contract tests plus current implementation provide evidence of shipped behavior.
3. `SKILL.md` is the operator-facing workflow contract and must reflect items 1 and 2.
4. Active `references/*.md` files own detailed runtime and artifact contracts.
5. `CONTEXT.md` owns terminology and summaries, not independent behavior.
6. Historical plans and superseded ADR text remain historical; corrections are appended or explicitly marked as superseded.

When implementation and the latest accepted ADR genuinely disagree, stop that work item and record a separate behavioral decision. Do not silently make prose match code.

## Design Constraints

- Follow TDD: add or tighten a failing contract test before each implementation or documentation correction.
- Keep tests deterministic, offline, and isolated from developer output.
- Do not change CLI flags, phase order, state transitions, artifacts, exit codes, prompts, or notification behavior.
- Do not run live capability canaries or use developer credentials as an acceptance gate.
- Do not rewrite historical ADR rationale. Append a correction or supersession note.
- Do not begin the oversized-module refactor in this plan.
- Do not add GitHub Actions workflows.
- If a genuine ADR/implementation behavior mismatch appears, stop that workstream, preserve a failing
  reproduction, and create a separate behavioral-fix plan. Plan 1 may not repair production behavior.

## Grill Decision Record

The plan was grilled and approved with these binding decisions:

1. Canonical test fixtures come from the last human-reviewed artifacts, never arbitrary local `output/`
   bytes. If no reviewed source exists, regenerate once under controlled inputs and review it before
   freezing its checksum.
2. Consumer counts and pins are recomputed mechanically from the approved fixture bytes. Parser or
   contract semantics are never weakened to preserve old numbers.
3. Full snapshots may be committed only after secret/internal-data review. Otherwise use deterministic
   redacted copies that preserve the required structure, counts, source hash, and provenance.
4. ADR 0021/0025 history remains intact; corrections are dated append-only amendments. A new ADR is
   required only for an actual decision change.
5. The poisoned-workspace proof targets catalog/plan/seed consumers; a repository-wide static guard
   prevents new live-output dependencies. Relocating the full monorepo is unnecessary.
6. Root `npm test` must be fully green. An unrelated pre-existing failure is separately triaged but still
   blocks Plan 1 completion.
7. Documentation tests pin load-bearing facts, not paragraph wording.
8. Root and skill-local Vitest use the same major and equivalent configuration.
9. `knowledge/_catalog.json` remains generated and gitignored; tests build catalog state from committed
   article sources in memory.
10. Obsolete operational incident history is removed from `SKILL.md` and retained in ADR/delivery history.
11. Error codes, exit codes, and structured markers are stable API. Human remediation prose may change
    when its replacement names a reachable action.
12. `SKILL.md` frontmatter version must equal the skill package version.
13. `run.sh` remains phase-order authority in Plan 1; introducing a shared registry is deferred to the
    decomposition plan.
14. Frozen fixture refresh is manual, diff-reviewed, checksum/provenance-updated, and never performed by
    a test.
15. Work lands as independently reversible workstream commits; each RED contract test lands with its GREEN
    correction.
16. Final evidence is written to this plan directory's `verification.md`.
17. Plan 2 unlocks only when this plan is marked `Completed`, `verification.md` records every required gate
    green, all remediation commits exist, and the worktree is clean.

## Workstream 1 — Pin the Authority Contract

### 1.1 Add active-document contract tests (RED)

Create `skills/qa-plan-orchestrator/scripts/test/activeDocsContract.test.mjs` with focused checks that initially expose the known drift. Create
`skillFrontmatterContract.test.mjs` separately as the sole owner of YAML frontmatter validation:

- `skillFrontmatterContract.test.mjs`: `SKILL.md` frontmatter contains `name`, `description`, `version`, and `command`.
- `activeDocsContract.test.mjs`: all remaining active-document checks below.
- The documented phase table includes `0.5` and `2.5` and orders `4a -> 4c (conditional) -> 4b -> 4.5` correctly.
- Every option printed by `run.sh --help` is represented in `SKILL.md` usage or argument documentation.
- Active operator docs do not describe port 9222, `FQPO_CDP_URL`, `figmaCapture.mjs`, or a script-side browser probe as current behavior.
- Active docs do not describe Phase 4.5 as owning a catalog-reindex preflight.
- Active docs describe capability fetch as default-on and the Confluence summarizer as live-dispatched.
- Active governance documents do not name missing owner files.

The checks should parse bounded sections or explicit contract markers rather than banning historical words from ADR history.

### 1.2 Clarify docs governance (GREEN)

Update `skills/qa-plan-orchestrator/references/docs-governance.md` so ownership points only to files that exist. The preferred ownership is:

- `SKILL.md`: operator workflow, phase sequence, CLI, high-level artifacts.
- `references/*.md`: detailed active contracts.
- `CONTEXT.md`: shared vocabulary.
- `docs/adr/*.md`: decisions and amendments.
- dated plans: implementation history and evidence, not active runtime authority.

Remove the phantom `reference.md` and active `references/qa-plan-contract.md` ownership entries unless this plan discovers a real consumer requiring those names. Do not restore duplicate contract files merely to satisfy stale governance prose.

## Workstream 2 — Make Tests Hermetic

### 2.1 Capability-discovery corpus test (RED)

Extend `capabilityDiscovery.test.mjs` to prove the test source is committed article content rather than `knowledge/_catalog.json`. The red test should fail if the regression case reads the generated catalog directly.

### 2.2 Build catalog state in memory (GREEN)

Change the BCIN-8194 real-reference test to call `buildCatalog(knowledgeDir)` against committed `knowledge/**/*.md` sources, or use a committed minimal fixture built from the same parser. Do not call `writeCatalogAndIndex` and do not modify the developer's catalog.

Retain both behavioral assertions:

- The Advanced Sort article is not proposed for a History List reference.
- The same article remains discoverable for a genuine Advanced Sort reference.

Add an assertion that the committed source metadata, not a generated cache, produced the candidate.

### 2.3 Freeze real-plan consumer fixtures (RED)

Add a failing test proving `coverageContractRealPlanSmoke.test.mjs` does not read from `output/qa-plan-orchestrator/`.

### 2.4 Replace mutable output with versioned fixtures (GREEN)

Create committed fixtures under:

`skills/qa-browser-test/scripts/test/fixtures/coverage-contract-real-plans/`

Include the BCIN-8337 and BCIN-8171 plan snapshots needed by the coverage-contract smoke test. Each fixture must carry adjacent provenance metadata containing:

- feature key;
- source run path and original generation timestamp;
- source file SHA-256;
- contract purpose;
- the command used to recompute pinned counts.

Source selection is strict: use the last human-reviewed artifact. If none exists, perform one controlled
regeneration, review the result, and only then freeze it. Run a secret/internal-data scan before commit.
When a complete snapshot cannot be committed safely, create a deterministic redacted derivative that
preserves the tested grammar, coverage structures, counts, source hash, and provenance.

Update the test to always read the committed fixtures. It must no longer skip based on local output presence. Recompute numeric pins once from those frozen bytes and review the resulting delta rather than copying the current mutable-output counts blindly.

Pin recomputation must be mechanical. Do not change parser behavior, coverage semantics, or validation
expectations merely to keep the old counts.

Apply the same migration to `skills/qa-browser-test/scripts/test/seedNormalizer.test.mjs`, which currently reads
`output/qa-plan-orchestrator/BCDA-9155/objects_to_create.json`. Move that seed into a committed
`seedNormalizer` fixture directory with adjacent provenance rather than adding a special-case exemption.

Every migrated fixture's provenance must use repository-relative, secret-reviewed source metadata and
must contain the fixture SHA-256. Add a test that recomputes the checksum and fails when the fixture and
its provenance record diverge.

Provide a manual fixture-refresh command that writes candidate fixtures and recomputed pin output for
review. It must never overwrite committed expectations during a test run.

### 2.5 Add a mutable-state dependency guard

Add a repository test that scans test sources for direct reads of:

- `knowledge/_catalog.json`, except tests explicitly exercising catalog I/O with a temp directory;
- `output/qa-plan-orchestrator/`, except tests whose purpose is to create and own a temporary output root.

The guard should reject hard-coded workspace output but permit `mkdtemp`-owned run directories and committed fixture paths.

### 2.6 Prove isolation dynamically

Static path scanning is a recurrence hint, not the acceptance proof. Add a shared test-root resolver for
the affected corpus/fixture tests and a subprocess isolation gate that re-runs them with an explicit
temporary test root containing:

- committed fixtures copied into their expected fixture locations;
- no `output/qa-plan-orchestrator` directory;
- a deliberately invalid `knowledge/_catalog.json`;
- explicit temporary `FQPO_RUN_DIR`, `FQPO_PARITY_MAP_DIR`, and knowledge roots where applicable.

The affected suites must pass in that environment. This proves indirect helpers and dynamically assembled
paths cannot recover developer catalog/output state even if they evade the static scanner. Do not rename or
hide the real workspace directories during the test; concurrent test runs must remain safe.

## Workstream 3 — Unify Root and Package-Local Test Execution

### 3.1 Reproduce cwd variance (RED)

Add path-resolution unit tests for helpers used by tests that currently call `resolve('docs/...')`, reference `.github/agents` from the process cwd, or spawn `skills/...` paths.

The tests must demonstrate identical resolved paths when `process.cwd()` is the repository root and when it is `skills/qa-plan-orchestrator`.

### 3.2 Make paths file-relative (GREEN)

Replace cwd-relative test constants with paths derived from `import.meta.url` and an explicit repository-root resolver. Extract a test-only helper if at least two suites need the same calculation.

Cover at minimum:

- ADR presence tests;
- agent-definition tests;
- refine subprocess tests;
- `run.sh` subprocess tests;
- fixture-generation subprocess tests.

Do not make production code depend on a test helper.

### 3.3 Align Vitest configuration

Ensure root and skill-local configurations use the same setup files, exclusions, and Vitest major. Align
the skill package with the root Vitest major while preserving its local `test` script for standalone
execution. Do not retain two major versions.

Acceptance requires both commands to exercise equivalent QPO behavior, even if the root command also covers other skills.
The supported invocations are defined precisely. From the repository root, first resolve:

`REPO_ROOT="$(git rev-parse --show-toplevel)"`

- from the repository root: `npm test --prefix "$REPO_ROOT/skills/qa-plan-orchestrator"`;
- from the package directory: `npm test`.

Do not claim that a relative `--prefix skills/...` works from arbitrary directories.

## Workstream 4 — Reconcile Active Contracts

### 4.1 `SKILL.md`

Update the operator contract to:

- add `version: 0.1.0` to frontmatter;
- assert the frontmatter version equals `skills/qa-plan-orchestrator/package.json`'s version;
- describe the workflow without the misleading "7-phase" label, or define clearly how numbered phases and subphases are counted;
- order all phases exactly as `run.sh` executes them;
- include all supported pipeline and refine options in usage;
- remove the 2026-07-17 failed-canary narrative from the current operator contract; retain it in ADR 0025
  and dated delivery history;
- keep current default-permissive HTTP risk language and live summarizer behavior;
- remove the unreachable statement that Phase-4.5 reindex failures bypass the optional downgrade, because Phase 4.5 no longer owns that preflight.

### 4.2 `CONTEXT.md`

Correct the following glossary entries:

- catalog normalization/reindex: Phase 0 owns refresh; retrieval retains a staleness backstop;
- XF audit: no Phase-4.5 preflight or `catalog_reindex_failed` source;
- sibling-plan lane: schema-v2 generation manifest, deterministic two-stage ranking, provenance-token consumption, and force-refresh isolation;
- UX preflight: deterministic phase step dispatching an agent-driven two-tier probe, with no CDP port;
- refine marker clearing: evidence arrival only, consistent with ADR 0016/0026.

### 4.3 ADR 0021 correction

Before changing the ADR, add a RED contract assertion that locates the latest ADR 0021 amendment and
requires the explicit `unstamped means legacy`, `warning only`, and `env seeds first stamp only` decisions.
The test must also prove these statements appear in an amendment/correction after the obsolete fallback
text rather than rewriting history in place.

Append a short correction to the sticky-mode amendment stating:

- unstamped pre-003 task means legacy;
- `FQPO_EXHAUSTIVE_DRAFT=1` on an unstamped task produces a warning but does not dispatch 4c;
- the env flag seeds only the first new `drafting_mode` stamp before phase 4a.

Reference the final review notes that removed the unsafe fallback.

### 4.4 ADR 0025 correction

Before changing the ADR, add a RED contract assertion that locates the latest ADR 0025 amendment and
requires `default-on`, live production wiring for fresh and refine, and the bounded cases in which the
summarizer remains inert. The test must reject `opt-in` or unqualified `inert by default` language in the
latest amendment while permitting those words in explicitly superseded historical sections.

Append a correction to the 2026-07-18b amendment stating:

- `FQPO_ENABLE_CAPABILITY_FETCH` is default-on, not opt-in;
- the summarizer is inert only when the lane is disabled, credentials are unavailable, or Confluence is not multi-hit;
- production phase 2.5 and refine both wire the live summarizer.

Do not alter the risk-accepted permissive-origin decision.

### 4.5 Runtime comments and messages

Before correcting comments or remediation text, add RED assertions in
`activeSourceContract.test.mjs`. Scope them to the named capability-fetch policy comments and
`describeCapabilityFetchFailure` message builder so historical test descriptions and ADR quotations
remain allowed. The assertions must reject current-tense `explicit opt-in`, `inert by default`, and
`wire the summarizer` language at those production sites.

Correct stale comments in `ensureCapabilityEvidence.mjs`, `runPhase2_5.mjs`, and `refine.mjs` that say "explicit opt-in" or "inert by default."

Review `describeCapabilityFetchFailure` remediation. Replace "wire the summarizer" with an action that is reachable when the already-wired summarizer fails, such as inspecting selection/export diagnostics, correcting credentials, or narrowing the legacy reference. Add a failing unit test for the corrected remediation before changing it.

## Workstream 5 — Recurrence Guards

Add narrow tests rather than one large brittle prose snapshot:

- `skillFrontmatterContract.test.mjs` for required YAML fields.
- `activeDocsContract.test.mjs` for architectural status statements.
- a CLI/documented-option parity test.
- a phase-order parity test using an exported or mechanically parsed phase sequence.
- `testFixtureIsolation.test.mjs` for mutable-state reads.
- ADR 0021/0025 latest-amendment contract tests that pin append-only correction placement.
- existing byte/snapshot tests remain authoritative for prompts and generated plans.

Do not require exact prose outside of load-bearing tokens and enumerations.

The phase-order test must mechanically parse the ordered `run_phase` calls in `run.sh`, including the
conditional 4c gate, and compare them with the `SKILL.md` phase table. Do not introduce a new production
phase registry in this plan.

## Execution Order

1. Capture the current failing root and package-local test outputs in the work log.
2. Add authority and isolation tests; confirm RED for the intended reason.
3. Fix capability-discovery catalog isolation.
4. Freeze QPO consumer fixtures and remove live-output reads.
5. Repair cwd-independent test paths and Vitest alignment.
6. Reconcile `SKILL.md`, `CONTEXT.md`, ADR amendments, governance, comments, and remediation text.
7. Add final recurrence guards. Throughout steps 2–7, land one independently reversible commit per
   completed workstream, keeping each RED test with its GREEN change.
8. Run all technical gates and capture their results without yet claiming plan completion.
9. Write `docs/2026-07-19-qa-plan-orchestrator-drift-remediation/verification.md` with commands,
   tool versions, pass counts, approved fixture hashes, and supplementary canary notes without raw secrets
   or oversized logs.
10. After verifying every required result is green, update this document's status to `Completed` and add
    the final verification summary.
11. Create one final closure commit containing `verification.md` and the status/summary update.
12. Run `git status --porcelain` after the closure commit and require empty output. If it is not empty,
    resolve or commit the remaining authorized evidence changes and repeat the cleanliness check.
13. Only after the closure commit exists and the post-commit cleanliness check passes, begin the
    module-decomposition plan.

## Verification Commands

Run from the repository root unless the command explicitly tests package-local behavior:

```bash
REPO_ROOT="$(git rev-parse --show-toplevel)"
npx vitest run skills/qa-plan-orchestrator/scripts/test/capabilityDiscovery.test.mjs
npx vitest run skills/qa-browser-test/scripts/test/coverageContractRealPlanSmoke.test.mjs
npx vitest run skills/qa-plan-orchestrator/scripts/test/activeDocsContract.test.mjs
npm test --prefix "$REPO_ROOT/skills/qa-plan-orchestrator"
(cd skills/qa-plan-orchestrator && npm test)
npm run eval:sibling-retrieval
npm run eval:feature-decision
npm run eval:capability-article
npm run eval:phase2_5-integration
npm run eval:capability-acquisition
npm test
```

No live canary belongs in the required gate. If an operator runs it separately, record it as supplementary evidence only.

## Acceptance Criteria

- Root `npm test` passes.
- With `REPO_ROOT="$(git rev-parse --show-toplevel)"`,
  `npm test --prefix "$REPO_ROOT/skills/qa-plan-orchestrator"` passes from the repository root.
- Plain `npm test` passes from the skill package directory.
- All listed offline evaluations pass, **except `eval:capability-article`**, which is governed by the
  regression contract below instead of by a pass/fail exit code.

### `eval:capability-article` regression contract

`npm run eval:capability-article` is RED by design: the committed capability-matrix article carries
pre-existing authorship debt that this plan is not authorized to re-ground. A non-zero exit is
therefore **not** by itself a failure. The evaluation is accepted only when **every** one of the
following holds:

1. `unsupported_confirmed` remains **exactly 18**;
2. `misplaced_unconfirmed` remains **exactly 18**;
3. the committed baseline pin reports **PASS** with **zero regressions**;
4. every other (expected-green) gate in the evaluation passes.

Any other result — a different count on either debt gate, a baseline-pin regression, or any
expected-green gate failing — is a **blocker**, not an accepted red.

`benchmarks/capability-article/baseline.json` must never be loosened, regenerated, or re-pinned to
absorb a regression. Re-grounding the article is separate, separately approved authorship work.
- `verification.md` records commands, versions, pass counts, and approved fixture hashes.
- No committed test depends on a developer-generated knowledge catalog.
- No committed test depends on mutable `output/qa-plan-orchestrator/*` content.
- `SKILL.md`, `CONTEXT.md`, ADR 0021, ADR 0025, active references, code comments, and remediation messages agree on the audited behaviors.
- Required SKILL frontmatter is present.
- Active governance names only existing owners.
- No production workflow, artifact, prompt, exit-code, or trust-boundary change is included.
- This document is marked `Completed`, all remediation workstreams plus the final evidence/status closure
  are committed, and a post-closure `git status --porcelain` returns empty before the module-decomposition
  prerequisite is considered satisfied.

## Rollback

Changes are separable by workstream. If a fixture or path migration causes unrelated failures, revert that workstream without reverting documentation corrections. Historical ADR amendments are append-only; a later reversal requires a new amendment rather than deleting this record.
