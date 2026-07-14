# Parity recall residual follow-up — implementation plan

- **Date:** 2026-07-14
- **Status:** approved after focused grill; implementation not started
- **Design:** `docs/superpowers/specs/2026-07-14-parity-recall-residual-follow-up-design.md`
- **Parent delivery:** `docs/superpowers/specs/2026-07-13-parity-capability-matrix-recall-fix-plan.md`
- **Baseline evidence:** `docs/2026-07-13-parity-recall-fix/ACCEPTANCE-RUN-2026-07-13.md`
- **Feature:** BCIN-8337

## Outcome and fixed constraints

Close the BCIN-8337 parity-recall residual without narrowing the benchmark or leaking its answers into
coverage authoring. All 96 golden leaves remain eligible. This includes Sort Rows, Sort Columns, Library
and BI Web modern-grid surfaces, middle-position column metrics, hierarchical/subtotal variants, iOS
consumption, and Workstation compatibility.

Acceptance uses the full 96-leaf denominator and passes through either:

1. deterministic recall `>= 0.70`; or
2. combined recall `>= 0.70` when all three calibration trials pass `>= 0.90` and the main recall
   dispatch uses the same resolved provider/model/settings identity as calibration.

The work must also retain duplicate rate `< 5%`. Plan size remains diagnostic. There is no scoped
recall, exclusion policy, filtered denominator, or golden rewrite in this plan.

## Execution rules

- Work from the repository root and follow red-green-refactor for every production change.
- Keep pure transformations separate from file I/O; use immutable return values and avoid shared state.
- Keep modules at or below 200 lines and functions at or below 50 lines. Extract before adding to the
  already-large `goldenOracle.mjs`.
- Never stage unrelated files. Use explicit paths in every `git add` or `git commit --only` command.
- Never expose the golden, scope audit, score bundle, judge output, or exact residual paths to a coverage
  authoring context.
- Do not edit `goldens/BCIN-8337.xmind`, calibration labels, frozen snapshots, ADR-0018 grammar, or
  rubric Rules 1/2/3.
- Use a new timestamped run directory for all acceptance evidence. Existing
  `output/qa-plan-orchestrator/BCIN-8337/` files are mixed-age diagnostics only.
- A started coverage round consumes one of exactly two slots even if it aborts.
- A non-mechanical calibration failure blocks judge-based certification, not deterministic coverage.

## Protected concurrent work

Before every commit, inspect `git status --short`. At plan-writing time these files belong to other work
and must not be modified, restored, or staged by this delivery:

```text
knowledge/domain/advanced-sort-editor-column-axis-metric-sort-library-report-BCIN-8337.md
knowledge/domain/capability-matrix-advanced-sort.md
knowledge/domain/advanced-sort-editor-column-axis-metric-sort-library-report-BCIN-8337.md.archived-20260714
skills/strategy-test/SKILL.md
skills/strategy-test/domain-skills/library/README.md
skills/strategy-test/domain-skills/library/create-snapshot.md
skills/strategy-test/domain-skills/library/dashboard-authoring/README.md
skills/strategy-test/domain-skills/library/dashboard-authoring/selector-catalog.md
skills/strategy-test/domain-skills/library/subscriptions.md
```

The round-1 object-axis task touches the currently modified capability article. It must begin by
reviewing that diff and incorporating the current owner's reviewed-status work instead of overwriting it.
If ownership is still active, pause only that edit; the audit and calibration tasks can proceed.

## Task 0 — Preflight and pin protected inputs

**Read/check:**

- `AGENTS.md`
- `CLAUDE.md`
- `docs/superpowers/specs/2026-07-14-parity-recall-residual-follow-up-design.md`
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/goldens/BCIN-8337.xmind`
- calibration JSON, frozen snapshots, and rubric files under
  `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/`

**Steps:**

1. Record `git rev-parse HEAD`, `git status --short`, Node version, and SHA-256 values for every
   protected fixture in the work log.
2. Confirm the design commit `3ac810f5` is reachable.
3. Capture the current diff for `knowledge/domain/capability-matrix-advanced-sort.md`; do not alter it.
4. Create a fresh run id only when live execution begins, for example
   `output/qa-plan-orchestrator/BCIN-8337/runs/2026-07-14T<HHMMSS>Z/`.
5. Run the current targeted baseline before changes.

**Commands:**

```bash
git status --short
git show --stat --oneline 3ac810f5
node --version
git diff -- knowledge/domain/capability-matrix-advanced-sort.md
npm run test:vitest -- skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.replay.test.mjs skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.recall.test.mjs skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.calibration.test.mjs skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.wiring.test.mjs skills/qa-plan-orchestrator/scripts/test/spineResolverInputs.test.mjs skills/qa-plan-orchestrator/scripts/test/runPhase2_5.test.mjs
```

No commit is required for preflight.

## Task 1 — Add the review-only 96-row scope audit

**Create:**

- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/audits/BCIN-8337.scope-audit.json`
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/helpers/scopeAuditValidator.mjs`
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/scopeAudit.test.mjs`

**Red:**

1. Write pure validator tests for exact top-level schema, golden digest, approval record, source ids,
   evidence references, ordered leaf equality, index sequence, and `eligible`-only outcomes.
2. Add negative cases for missing, duplicate, extra, reordered, non-eligible, and digest-drift rows.
3. Add an integration test expecting the missing BCIN audit to contain exactly 96 ordered rows.
4. Add a dependency-boundary test that scans production scorer, phase-2.5, prompts, and knowledge paths
   and fails if they reference `BCIN-8337.scope-audit.json` or import the audit helper.
5. Run the test and record the expected missing-artifact failure.

**Green:**

1. Implement the validator in the test helper; keep all golden/audit loading in test code.
2. Generate the candidate rows mechanically from the loaded golden only for review preparation.
3. Review every row, record `outcome: eligible`, a non-empty reason, and evidence ids resolving to the
   approved operator record or primary sources.
4. Compute `golden_sha256` and source excerpt digests from exact committed bytes.
5. Re-run the audit tests and dependency-boundary scan.

**Verify:**

```bash
npm run test:vitest -- skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/scopeAudit.test.mjs
rg -n "BCIN-8337\.scope-audit|scopeAuditValidator" skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib skills/qa-plan-orchestrator/scripts/lib skills/qa-plan-orchestrator/prompts knowledge
```

The `rg` command must return no production reference. Commit only the three Task 1 paths.

**Commit:** `test(qa-plan-orchestrator): lock full BCIN-8337 audit scope`

## Task 2 — Record ADR 0023 and bundle-v3 vocabulary

**Create:**

- `docs/adr/0023-three-trial-calibration-and-live-judge-execution-identity.md`
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/adr0023.presence.test.mjs`

**Modify:**

- `CONTEXT.md`

**Red:**

Add a presence/semantics test requiring:

- three identical calibration trials and all-pass `>= 0.90` policy;
- stable calibration and recall request ids;
- dispatcher receipts and canonical resolved execution identity;
- bundle version 3 for calibration semantics only;
- raw denominator 96 and no scoped metric;
- deterministic acceptance independent of judge trust;
- diagnostic-first branching and golden-information firewall.

Run the test and record its failure before adding the ADR/glossary text.

**Green:**

1. Write ADR 0023 with context, decision, alternatives, consequences, compatibility, and rollback.
2. Update the `Golden oracle`, `Calibration replay`, and `Split recall` entries in `CONTEXT.md`.
3. Do not imply bundle v2 data has v3 trust semantics; old bundles remain historical inputs only.

**Verify:**

```bash
npm run test:vitest -- skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/adr0023.presence.test.mjs
```

**Commit:** `docs(qa-plan-orchestrator): define three-trial judge trust contract`

## Task 3 — Implement dispatch-receipt and identity primitives

**Create:**

- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/judgeDispatchReceipt.mjs`
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/judgeDispatchReceipt.test.mjs`

**Red:**

Test pure functions for:

- exact receipt schema and `schema_version: 1`;
- exact manifest-byte SHA-256 equality;
- one row per expected request id with no missing, unknown, or duplicate ids;
- non-empty `provider_route` and `resolved_model_id`;
- `inference_settings` as an exact object, including valid `{}`;
- canonical identity with exactly `provider_route`, `resolved_model_id`, and recursively canonicalized
  `inference_settings`;
- identity equality independent of object-key insertion order but sensitive to any route/model/setting
  change;
- error accumulation without throwing away readable result evidence.

Run the new test and record the module-not-found failure.

**Green:**

Implement small pure functions for canonical JSON, receipt validation, request-id set comparison,
execution identity extraction, and digesting. Keep filesystem reads/writes in callers. Return immutable
data plus explicit errors; do not mutate receipt inputs.

**Verify:**

```bash
npm run test:vitest -- skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/judgeDispatchReceipt.test.mjs
```

**Commit:** `feat(qa-plan-orchestrator): validate judge dispatch identity`

## Task 4 — Emit schema-2 recall and three-trial calibration manifests

**Modify:**

- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/goldenOracle.mjs`
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.replay.test.mjs`
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.recall.test.mjs`

**Create if extraction is needed:**

- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/calibrationReplay.mjs`

**Red:**

1. Update recall-manifest tests to require schema 2, request id `recall-main`, exactly one result path,
   and `eval/golden_oracle_recall_dispatch_receipt.json`.
2. Update calibration-manifest tests to require six requests with ids `trial-1-feature`,
   `trial-1-rule3`, through `trial-3-rule3`, unique trial result paths, `trial`, `set_key`, and
   `eval/golden_oracle_calibration_dispatch_receipt.json`.
3. Assert every trial renders the same prompt contract for the same set and that trial/output metadata
   does not alter canonical contract identity.
4. Assert result paths cannot collide and request order is deterministic.

Run both suites and record the schema-1 failures.

**Green:**

1. Extract manifest planning from `goldenOracle.mjs` if needed to preserve size limits.
2. Emit schema 2 without changing frozen plans, labels, rubric text, or requested judge model.
3. Preserve the public imports used by existing tests/callers through re-exports if code moves.
4. Keep manifests pending until dispatcher-owned results and receipts exist.

**Verify:**

```bash
npm run test:vitest -- skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.replay.test.mjs skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.recall.test.mjs
```

**Commit:** `feat(qa-plan-orchestrator): emit three-trial judge manifests`

## Task 5 — Score three trials and serialize bundle version 3

**Modify:**

- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/goldenOracle.mjs`
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/calibrationReplay.mjs`
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.calibration.test.mjs`
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.wiring.test.mjs`

**Red:**

Add tests for:

- six absent results => `calibration: null`, `untrusted: null`;
- a partial set remains pending and never emits aggregate trust;
- six complete results calculate three agreements and use their minimum as aggregate agreement;
- every trial must pass 0.90 and share one valid contract for `replay_trusted: true`;
- requested model, resolved model, provider route, settings, prompt, rubric, label, or snapshot drift
  invalidates the common contract;
- after calibration but before recall result/receipt, recall execution and overall trust are `null`;
- main result with missing/invalid/mismatched receipt makes `recall_execution_matches: false`,
  `trusted: false`, and `untrusted: true` while retaining raw recall numbers;
- matching main receipt makes `trusted === replay_trusted`;
- omitted expected leaves are disagreements; malformed/duplicate/unknown leaves, invalid verdicts, and
  missing covered evidence fail loudly;
- new bundles emit version 3 and the exact design fields; compatibility readers do not reinterpret v2.

Run the tests and record the expected version/policy failures.

**Green:**

1. Build one canonical contract per trial using receipt identities and byte digests.
2. Exclude trial number, result content, and output paths from the contract.
3. Validate all readable receipts whenever their result files exist.
4. Aggregate agreement by minimum and trust by all-pass plus valid common contract.
5. Compare the main receipt's canonical identity to all six calibrated identities.
6. Serialize bundle v3 pending/completed states exactly as the design specifies.
7. Keep deterministic, judge, and combined raw recall visible regardless of judge trust.

**Verify:**

```bash
npm run test:vitest -- skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.calibration.test.mjs skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.wiring.test.mjs skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.replay.test.mjs skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.recall.test.mjs
```

**Commit:** `feat(qa-plan-orchestrator): enforce bundle v3 calibration trust`

## Task 6 — Add the calibration diagnostic and branch gate

**Create:**

- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/calibrationDiagnostic.mjs`
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/calibrationDiagnostic.test.mjs`

**Modify:**

- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/goldenOracle.mjs`
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.wiring.test.mjs`

**Red:**

Test the exact diagnostic schema and one row per expected leaf per trial. Cover the required precedence:

1. malformed result file;
2. omitted verdict;
3. malformed verdict;
4. missing covered evidence;
5. model variance;
6. stable semantic disagreement;
7. agreement.

Assert counts reconcile, trial result paths/digests are recorded, partial diagnostics never claim an
aggregate, and a diagnostic cannot change trust policy.

**Green:**

Implement classification as a pure transformation over frozen labels, validated contracts, and parsed
results. Write `eval/golden_oracle_calibration_diagnostic.json` atomically from the orchestration layer.

**Verify:**

```bash
npm run test:vitest -- skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/calibrationDiagnostic.test.mjs skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.wiring.test.mjs
```

**Commit:** `feat(qa-plan-orchestrator): diagnose calibration disagreements`

## Task 7 — Build the coverage-information firewall and two-round ledger

**Create:**

- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/coverageTelemetry.mjs`
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/coverageRepairContext.mjs`
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/coverageRoundLedger.mjs`
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/scripts/coverageRepair.mjs`
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/coverageTelemetry.test.mjs`
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/coverageRepairContext.test.mjs`
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/coverageRoundLedger.test.mjs`

**Red — telemetry:**

- accept only `schema_version`, `feature_id`, spine/score digests, source-spine dimension counts, and the
  numeric unmapped bucket;
- reject labels, values, examples, evidence, judge-derived data, free-form fields, arbitrary categories,
  negative/non-integer counts, duplicate dimension ids, and reconciliation errors;
- map only to exact dimension ids loaded from the source-backed spine;
- prove output is deterministic-lane-only.

**Red — repair context:**

- allow only approved primary-source paths, reviewed capability articles, source spine, and round-2
  telemetry with exact byte digests;
- reject golden/audit paths, score bundles, recall/calibration results, diagnostics, residual exports,
  final plans, and arbitrary files;
- require no telemetry for round 1 and validated telemetry for round 2;
- prove the dispatch input is constructed only from the validated context.

**Red — ledger:**

- exact schema, contiguous round numbers, legal `open`/`scored`/`aborted` fields, and digest checks;
- round 1 `source-expansion` with null telemetry;
- round 2 `telemetry-repair` with required telemetry;
- reject a third round, simultaneous open rounds, or round 2 without a prior score;
- append the row atomically when context is written, before author dispatch;
- count aborted rounds and permit byte-identical infrastructure retries inside the existing round.

**Green:**

Implement each pure contract in its own module. Keep path policy explicit and fail closed. The CLI may
perform atomic file I/O for `sanitize`, `open`, `score`, and `abort`, but it must delegate validation and
state transitions to pure functions.

**Verify:**

```bash
npm run test:vitest -- skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/coverageTelemetry.test.mjs skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/coverageRepairContext.test.mjs skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/coverageRoundLedger.test.mjs
```

**Commit:** `feat(qa-plan-orchestrator): bound source-backed coverage repair`

## Task 8 — Run three-trial calibration and take exactly one diagnosis branch

**Evidence outputs in the fresh run:**

- `eval/golden_oracle_calibration_replay_manifest.json`
- `eval/golden_oracle_calibration_dispatch_receipt.json`
- six unique calibration result files
- `eval/golden_oracle_calibration_diagnostic.json`

**Steps:**

1. Generate the schema-2 replay manifest in the fresh run.
2. Dispatch all six requests through the same provider route/model/settings. The dispatcher, not the
   scorer, writes the exact receipt after dispatch.
3. Score the replay and inspect every diagnostic leaf.
4. Record one branch in the run notes:
   - **all pass:** make no calibration fix and retain judge certification as available;
   - **mechanical harness defect:** first add a minimal failing regression test, then fix only that defect,
     re-run all six requests, and record before/after evidence;
   - **model/semantic/label/rubric issue:** make no policy or fixture change, record judge certification as
     blocked, and continue Task 9 on the deterministic path.
5. If a non-mechanical change is desired, stop that policy thread and create a separate design/ADR. Do
   not consume a coverage round for calibration work.

**Verify:**

```bash
npm run test:vitest -- skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.calibration.test.mjs skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/calibrationDiagnostic.test.mjs
```

Commit only a proven mechanical fix and its regression test. Otherwise commit the diagnostic evidence
with the later acceptance record, not raw secrets or environment metadata.

## Task 9 — Coverage round 1: object-type axes and systematic source expansion

**Modify only after the concurrent-edit preflight:**

- `knowledge/domain/capability-matrix-advanced-sort.md`
- `skills/qa-plan-orchestrator/scripts/test/capabilityMatrixArticle.test.mjs`
- `skills/qa-plan-orchestrator/scripts/test/spineResolverInputs.test.mjs`
- `skills/qa-plan-orchestrator/scripts/test/runPhase2_5.test.mjs`

**Read/possibly modify only if a red test proves loss:**

- `skills/qa-plan-orchestrator/scripts/lib/spineResolverInputs.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/runPhase2_5.mjs`
- source-backed article, resolver, drafting, compression, or deterministic-credit files implicated by
  the systematic audit.

**Red — known object-type gap:**

1. Update the real-article parser expectation so `object-type.axes` must equal `['rows', 'columns']`.
2. Add pure expansion cases proving `object-type-rows` and `object-type-columns` preserve values,
   provenance, status, and rationale; do not mutate input; are idempotent; and do not leave an unsuffixed
   duplicate.
3. Add phase-2.5 integration asserting both ids persist from the real article.
4. Reconcile the article-status assertion with the concurrent reviewed-status change; do not revert it
   merely to satisfy the older test.
5. Run the tests and record the failure before editing the article or implementation.

**Green — known object-type gap:**

1. Add `axes: rows | columns` to the source-backed object-type stanza while preserving current article
   ownership changes and citations.
2. If the existing generic expansion already passes after the article edit, make no algorithm change.
3. If it fails, make the smallest pure generic fix and retain metric-data-type behavior.

**Systematic round-1 audit:**

1. Build `context/coverage_repair_context_round-1.json` from primary evidence, reviewed capability
   articles, and source spine only.
2. Atomically open round 1 in `eval/coverage_round_ledger.json` before any author dispatch.
3. Audit source-backed dimensions across Sort Rows, Sort Columns, hierarchical/subtotal, Xfunc, I18n,
   Library modern grid, BI Web modern grid, iOS consumption, and Workstation compatibility.
4. Fix each proven loss at the earliest truthful layer. For every production change, add a local failing
   test first. Golden leaf text and exact residuals are not valid justifications or author inputs.
5. Rebuild phase 2.5 and the plan using only the validated round context.

**Verify:**

```bash
npm run test:vitest -- skills/qa-plan-orchestrator/scripts/test/capabilityMatrixArticle.test.mjs skills/qa-plan-orchestrator/scripts/test/spineResolverInputs.test.mjs skills/qa-plan-orchestrator/scripts/test/runPhase2_5.test.mjs skills/qa-plan-orchestrator/scripts/test/spineCompletenessContract.test.mjs
```

**Commit:** `fix(qa-plan-orchestrator): preserve object types across both sort axes`

Use additional small commits for other independently proven round-1 losses; never bundle speculative
coverage changes.

## Task 10 — Fresh score and optional coverage round 2

**Round-1 score:**

1. Generate a fresh final plan from the round-1 source context.
2. Generate and fulfill the schema-2 main recall manifest. Its dispatcher receipt must have request id
   `recall-main` and the exact resolved execution identity.
3. Score all 96 leaves and close round 1 as `scored` with exact context and score bundle digests.
4. Report deterministic, judge, combined, trust state, three calibration agreements, duplicate rate,
   scenario count, and bytes.

**Stop/continue decision:**

- If deterministic recall is `>= 0.70`, certification passes regardless of judge trust; skip round 2.
- If trusted combined recall is `>= 0.70`, certification passes; skip round 2.
- Otherwise, if the round ledger has one slot left, sanitize deterministic-only category counts and open
  round 2.
- If round 1 was aborted, it still consumed a slot; the next round is the final permitted slot.

**Round 2:**

1. Produce allowlisted telemetry from the prior score and source spine.
2. Validate count reconciliation and prove the telemetry contains no leaf strings or judge data.
3. Build `context/coverage_repair_context_round-2.json` from approved sources, spine, and sanitized
   telemetry; atomically append the round-2 ledger row before authoring.
4. Repair only remaining source-evidenced dimension gaps. Every code change still begins with a failing
   test; telemetry counts alone do not justify invented behavior.
5. Rebuild and score once. Close round 2 as `scored` or `aborted`. Do not start a third round.

**Commands:**

```bash
SPAWN_BRIDGE=orchestrator LLM_GRADER_BRIDGE=manifest FQPO_EXHAUSTIVE_DRAFT=1 STRATEGY_KNOWLEDGE_AUTO_PROMOTE=false npm run eval -- --feature BCIN-8337 --allow-provisional-ux
```

Confirm the current CLI accepts these options during Task 0; adjust invocation syntax only, not the
approved semantics, if the runner contract differs.

## Task 11 — Acceptance close-out and full verification

**Create:**

- `docs/2026-07-14-parity-recall-residual-follow-up/ACCEPTANCE-RUN-<date>.md`
- `docs/2026-07-14-parity-recall-residual-follow-up/coverage-round-ledger.json`

**Modify:**

- `TODOS.md`
- `HANDOFF.md` (local ignored operational handoff unless the operator separately requests a commit)

**Acceptance record must include:**

- exact source/run/plan/spine/score/receipt/diagnostic/ledger digests;
- bundle, rubric, requested judge model, resolved provider/model/settings identity, golden digest, and
  three calibration trial agreements;
- deterministic, judge, and combined raw recall over 96, with the exact trusted-decision path;
- duplicate rate, scenario count, bytes as diagnostic, and provisional/Figma state;
- calibration diagnosis branch and any separate methodology blocker;
- both coverage rounds or the explicit reason round 2 was skipped;
- unresolved residuals stated as open, never reported as complete.

Copy the final working ledger byte-for-byte to the docs directory and record its SHA-256. Update
`TODOS.md` so completed mechanical work is closed and semantic/trust/recall residuals remain explicit.

**Targeted verification:**

```bash
npm run test:vitest -- skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/scopeAudit.test.mjs skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/adr0023.presence.test.mjs skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/judgeDispatchReceipt.test.mjs skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.replay.test.mjs skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.recall.test.mjs skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.calibration.test.mjs skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/calibrationDiagnostic.test.mjs skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/coverageTelemetry.test.mjs skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/coverageRepairContext.test.mjs skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/coverageRoundLedger.test.mjs skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.wiring.test.mjs skills/qa-plan-orchestrator/scripts/test/capabilityMatrixArticle.test.mjs skills/qa-plan-orchestrator/scripts/test/spineResolverInputs.test.mjs skills/qa-plan-orchestrator/scripts/test/runPhase2_5.test.mjs
```

**Repository gates:**

```bash
npm test
npm run test:bash
npm run test:bash:cleanup
```

`npm test` already includes the Bash gates, but run them directly if isolation is needed to distinguish
the known machine-local `nvm.sh` latency from a product regression.

**Protected-fixture diff guards:**

```bash
git diff --exit-code -- skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/goldens skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/calibration skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/snapshots
git diff --check
git status --short
```

Also compare the exact rubric Rules 1/2/3 files and ADR-0018 grammar files to the Task 0 hashes. Review
module/function sizes before the final code commit.

**Final commit:** `docs(qa-plan-orchestrator): record recall residual acceptance`

## Branch outcomes

The delivery is complete only in one of these evidence-backed states:

1. **Deterministic pass:** deterministic recall `>= 0.70`; the BCIN recall gate passes even if the judge
   methodology residual stays open.
2. **Trusted combined pass:** all three trials pass, receipt identities match, and combined recall is
   `>= 0.70`.
3. **Honest residual:** two coverage slots are exhausted or no source-backed repair remains, and trusted
   recall is below target. The acceptance record remains failed/open and names the residual.

A model/semantic calibration diagnosis may coexist with outcomes 1 or 3. It cannot be converted into a
trusted combined pass without a separate approved design and ADR.
