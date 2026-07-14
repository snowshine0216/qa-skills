# Parity recall residual follow-up — design

- **Date:** 2026-07-14
- **Status:** approved after focused grill; implementation not started
- **Parent plan:** `docs/superpowers/specs/2026-07-13-parity-capability-matrix-recall-fix-plan.md`
- **Baseline evidence:** `docs/2026-07-13-parity-recall-fix/ACCEPTANCE-RUN-2026-07-13.md`
  and `docs/2026-07-13-parity-recall-fix/MISSING-SCOPE.md`
- **Primary feature evidence:** the BCIN-8337 Jira, Confluence, and Figma captures under
  `output/qa-plan-orchestrator/BCIN-8337/context/`; any evidence needed after the current checkout is
  embedded as a bounded excerpt plus stable source locator and digest in a committed audit artifact
- **Operator decision:** the full 96-leaf golden is the acceptance denominator. No leaf is excluded.

## 1. Context

The 2026-07-13 acceptance run improved BCIN-8337 combined recall from 8.3% to 49.0%: 20/96 leaves
were credited deterministically and 27/96 by the judge. Duplicate rate was 0. The plan was 69,717
bytes against a 60,667-byte diagnostic ceiling. The score was not certified because the calibration
replay agreed with 18/24 hand labels (0.75), below the 0.90 trust threshold.

The previous residual analysis treated much of the golden as outside the ticket scope. A primary-source
review and focused operator grill rejected that premise:

- all `Sort Rows` behavior is required regression coverage;
- both Library and BI Web modern-grid surfaces are in scope;
- middle-position column metrics and hierarchical/subtotal variants are feature coverage;
- iOS consumption is affected by the persisted sort result;
- both Workstation editor leaves remain compatibility coverage;
- every other golden leaf remains eligible by default.

The accepted denominator is therefore 96/96. There is no evidence-backed exclusion and no reason to add
runtime denominator-filtering machinery. The remaining work has two independent axes:

1. improve source-backed coverage without leaking the golden answer key into authoring; and
2. make the judge trust decision repeatable and auditable.

The gitignored `output/qa-plan-orchestrator/BCIN-8337/` directory currently contains mixed-age run
artifacts. A future acceptance run must use a new timestamped directory and must not overwrite or treat
the current output as authoritative.

## 2. Goals

- **G1 — Lock scope honestly.** Record a machine-readable, golden-hash-bound 96-row audit in which every
  leaf is eligible. The audit is review evidence, never a scorer input or drafting source.
- **G2 — Restore judge trust.** Replace the single calibration replay with three identical-contract
  trials, record their contract identity, and require every trial to reach 0.90.
- **G3 — Recover real coverage.** Fix the known `object-type` per-axis gap, then run at most two bounded
  source-backed coverage rounds across the full eligible capability.
- **G4 — Preserve benchmark integrity.** Coverage authors may use Jira, Confluence, Figma, legacy product
  documentation, reviewed capability articles, and sanitized dimension telemetry. They may not use the
  golden, the 96-row audit, or exact residual leaf paths.
- **G5 — Certify only trusted recall.** Pass the 0.70 gate through deterministic recall alone or through
  combined recall whose judge lane passes the three-trial trust contract.
- **G6 — Keep residuals honest.** If trusted recall remains below 0.70 after two rounds, leave the overall
  residual open. If calibration reveals a semantic policy problem, stop for a new design/ADR rather than
  changing labels or rubric semantics inside this work.

## 3. Non-goals

- Do not add scoped-denominator, scope-policy, or runtime disposition-filtering code.
- Do not emit raw/scoped dual recall; bundle version 3 continues to use the full 96-leaf raw denominator.
- Do not edit, trim, regenerate, or shard `goldens/BCIN-8337.xmind`.
- Do not use golden leaf strings, the scope audit, or exact residual paths as plan-authoring input.
- Do not lower the 0.90 calibration threshold or relabel frozen calibration fixtures.
- Do not claim that more live deterministic credit improves the separate calibration replay.
- Do not pre-authorize a rubric, model-consensus, label, or hybrid-trust change before diagnosis.
- Do not retune the size formula or remove unique coverage to reach 60,667 bytes. Size stays diagnostic.
- Do not solve the machine-local `nvm.sh` startup delay or perform unrelated branch/repository cleanup.

## 4. Decisions

### 4.1 Full denominator, audit-only scope record

All 96 leaves are eligible. The design keeps a scope audit because the rejected 48/48 proposal showed
that denominator decisions need durable evidence. The audit does not change scoring behavior.

The production scorer continues to calculate:

```text
deterministic = deterministic_covered / 96
judge = judge_covered / 96
combined = (deterministic_covered + judge_covered) / 96
```

There is no exclusion set, filtered numerator, filtered denominator, or scoped target.

### 4.2 Trusted acceptance rule

Recall is certified when either condition is true:

1. `recall.deterministic >= 0.70`; or
2. `calibration.trusted == true`, the live recall judge's resolved execution identity matches the
   calibrated identity, and `recall.combined >= 0.70`.

An untrusted judge contribution cannot push the plan across the threshold. If deterministic recall alone
passes while calibration fails, BCIN-8337 recall may pass on deterministic evidence, but the judge-
calibration methodology residual remains open.

### 4.3 Two bounded coverage rounds

The earlier one-adjustment G6 protocol is replaced for this residual by two bounded rounds:

1. systematic expansion from primary and reviewed legacy capability evidence;
2. one repair round using sanitized root/dimension-level telemetry only.

If trusted recall is still below 0.70, stop and file the remaining gap. Iterating against exact golden
residuals is prohibited.

### 4.4 Calibration policy is versioned architecture

Three-trial all-pass calibration changes persisted trust semantics and meets the repository's
three-of-three ADR bar. Implementation must add ADR 0023 and update the existing `Calibration replay`,
`Golden oracle`, and `Split recall` entries in `CONTEXT.md`.

Bundle version 3 is required solely for the three-trial calibration contract. It is not a scoped-recall
version. Results are comparable only within the same `(bundle_version, rubric_version, judge_model_id,
calibration.policy_version, calibration.contract_sha256, calibration.recall_execution_sha256)` identity.

## 5. Architecture and boundaries

### 5.1 Review-only scope audit

**Location:**
`skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/audits/BCIN-8337.scope-audit.json`

**Purpose:** prove that all 96 loaded golden leaves were reviewed and retained. The audit is loaded only
by an audit consistency test. `scoreGoldenOracle`, phase 2.5, drafting prompts, capability articles, and
coverage agents must never load it.

**Schema:**

```json
{
  "schema_version": 1,
  "feature_id": "BCIN-8337",
  "golden_sha256": "25868a310de653e430063f347682e38e9b0ffe665c17a2b631ecba6d6124da6a",
  "decision": "all-leaves-eligible",
  "approval": {
    "status": "approved",
    "approved_by": "operator",
    "approved_on": "2026-07-14",
    "record": "repo:docs/superpowers/specs/2026-07-14-parity-recall-residual-follow-up-design.md#appendix-a-focused-grill-decisions"
  },
  "sources": [
    {
      "id": "OP-2026-07-14-SCOPE",
      "kind": "operator-decision",
      "locator": "repo:docs/superpowers/specs/2026-07-14-parity-recall-residual-follow-up-design.md#appendix-a-focused-grill-decisions",
      "captured_on": "2026-07-14",
      "content_sha256": "<lowercase SHA-256 of the committed approval record>",
      "excerpt": "All 96 golden leaves remain eligible."
    }
  ],
  "outcomes": [
    {
      "index": 1,
      "leaf": "<exact path-qualified golden leaf>",
      "outcome": "eligible",
      "reason": "<reviewed reason>",
      "evidence_ids": ["OP-2026-07-14-SCOPE"]
    }
  ]
}
```

The audit validator used by tests is pure after file/golden loading and enforces:

- exactly the seven top-level keys shown;
- exact feature id and raw-golden SHA-256;
- an approved, dated, repository-anchored approval record;
- unique, non-empty source ids with stable Jira, Confluence, or repository locators, source digests,
  and bounded excerpts;
- exactly 96 outcomes for BCIN-8337, indexed 1–96, with a byte-for-byte one-to-one match to the loaded
  golden leaf order;
- `outcome == "eligible"` for every row;
- non-empty reasons and non-empty, unique evidence ids that resolve to `sources`.

The generic helper validates set/order equality without hard-coding golden content. The BCIN integration
test asserts the 96 count and the all-eligible decision. The audit may not be imported from production
code; a dependency-boundary test scans scorer, phase-2.5, prompt, and knowledge paths for its basename.

### 5.2 Three-trial calibration and bundle version 3

The frozen plan snapshots, hand labels, threshold, rubric Rules 1/2/3, and separate-replay architecture
remain unchanged. Bundle version 3 changes the replay count and aggregate trust policy.

Each calibration run dispatches six requests:

- feature calibration set for trials 1, 2, and 3;
- rule-3 certification set for trials 1, 2, and 3.

Result paths are unique:

```text
golden_oracle_calibration_replay_trial-<N>_feature_result.json
golden_oracle_calibration_replay_trial-<N>_rule3_result.json
```

The replay manifest schema increments to 2 and gives every request a stable id (`trial-1-feature`
through `trial-3-rule3`), `trial`, and `set_key`. It also names one required dispatcher-owned sidecar:

```text
eval/golden_oracle_calibration_dispatch_receipt.json
```

The component that fulfills the manifest writes that receipt after dispatching the six requests. Its
schema is exact:

```text
schema_version: 1
manifest_sha256: lowercase SHA-256 of exact manifest bytes
requests[]: { request_id, provider_route, resolved_model_id, inference_settings }
```

There is exactly one receipt row per manifest request id. `provider_route` and `resolved_model_id` are
non-empty strings; `inference_settings` is the exact JSON object used by the dispatcher (an empty object
is valid when the provider exposes no configurable settings). Unknown, missing, or duplicate ids and a
manifest digest mismatch are contract errors.

The main recall manifest also increments to schema 2. Its single request id is `recall-main`, and its
dispatcher writes `eval/golden_oracle_recall_dispatch_receipt.json` with the same receipt schema and one
matching row. A canonical judge-execution identity contains exactly
`{provider_route, resolved_model_id, inference_settings}`. All six calibration requests must share one
identity, and the main recall identity must equal it before judge-derived combined recall is trusted.

Each trial builds a canonical contract containing:

- policy version and 0.90 threshold;
- rubric version and raw-file digest;
- requests sorted by set key (`feature`, then `rule3`);
- requested judge model id from the manifest plus resolved model id, provider route, and inference
  settings from the dispatch receipt;
- calibration JSON, frozen snapshot, and fully rendered prompt digests.

Trial number, output paths, and result content are excluded from the contract. Canonical JSON uses UTF-8,
recursively sorted object keys, preserved array order, and no insignificant whitespace. All three trial
contract digests must match.

The scorer always validates the receipt when result files exist. Missing/invalid receipt metadata does
not discard readable verdicts: trial agreement and the diagnostic are still computed, required metadata
is represented as `null` in the canonical contract, `contract_valid` is false, and
`calibration.contract_errors` names every missing/mismatched request. Trial contract digests are still
computed; aggregate `contract_sha256` is the common digest only when the three digests match, otherwise
it is `null`. Trust is false whenever the receipt contract is invalid.

Bundle version 3 records:

```text
calibration.agreement = minimum trial agreement
calibration.replay_trusted = contract_valid && every trial agreement >= 0.90
calibration.trusted = replay_trusted && recall_execution_matches
calibration.threshold = 0.90
calibration.policy_version = "three-trial-all-pass-v1"
calibration.contract_sha256
calibration.contract_valid
calibration.contract_errors[]
calibration.trials[]
calibration.recall_execution_sha256
calibration.recall_execution_matches
untrusted = calibration.trusted == null ? null : !calibration.trusted
```

`replay_trusted` means the three calibration trials have a valid common contract and each reaches 0.90.
After the six calibration results exist but before the main recall result/receipt exists,
`recall_execution_sha256`, `recall_execution_matches`, `calibration.trusted`, and `untrusted` are `null`;
trial agreement remains visible. Once the main result exists, a missing/invalid recall receipt or identity
mismatch makes `recall_execution_matches` false, `calibration.trusted` false, and `untrusted` true while
preserving raw judge/combined numbers as explicitly untrusted. A matching receipt makes
`calibration.trusted = replay_trusted`.

Pending behavior remains explicit: until all six result files exist, `calibration` and `untrusted` are
`null`. Partial-trial diagnostics may be written to the sidecar but never produce an aggregate.
Unreadable/invalid JSON, wrong shapes, duplicate/unknown leaves, invalid verdicts, or empty evidence on
`covered` hard-fail once a result path exists. An omitted expected leaf is a disagreement, not pending.

### 5.3 Calibration diagnostic and fix boundary

`eval/golden_oracle_calibration_diagnostic.json` records:

```text
schema_version: 1
policy_version: "three-trial-all-pass-v1"
contract_sha256: string|null
trials[]: { trial, contract_sha256, result_files[], verdict_counts, trial_errors[] }
leaves[]: { leaf, label, per_trial[], aggregate_class }
aggregate_counts: { agreement, model_variance, stable_semantic_disagreement,
                    omitted_verdict, malformed_verdict, missing_covered_evidence }
```

Every expected calibration leaf has three per-trial rows. Aggregate classification uses this precedence:

1. malformed result file;
2. omitted verdict;
3. malformed verdict;
4. missing covered evidence;
5. model variance;
6. stable semantic disagreement;
7. agreement.

Only a proven mechanical harness defect may be fixed within this implementation plan, and only after a
failing regression test. Model variance, rubric ambiguity, label concerns, or a proposed hybrid trust
policy stop calibration-policy changes and judge-based certification and require a new operator-approved
design/ADR. They do **not** cancel the independent deterministic coverage rounds: coverage may continue,
and deterministic recall may still satisfy the trusted acceptance rule. Calibration labels, rubric v3,
and frozen snapshots are never silently changed.

### 5.4 Source-backed coverage expansion

Coverage work begins only after the calibration diagnosis is available.

#### Round 1 — systematic source expansion

The first known fix is `object-type` axis enrichment: the capability article declares both axes and phase
2.5 mechanically persists `object-type-rows` and `object-type-columns` with identical values and
provenance. Red tests establish article parsing, pure expansion, idempotence, immutability, and persisted
spine output before the article or implementation changes.

Round 1 then audits all source-backed capability dimensions already available to the pipeline: grid
structure, metric/object types, hierarchical behavior, Xfunc, I18n, platform/consumption, and parity
round-trips. Missing coverage is fixed at the earliest truthful layer:

- capability article when the source-backed dimension/value is absent;
- spine resolver/validation when a declared dimension is lost;
- drafting/compression only when a persisted spine row is not represented in the final plan;
- deterministic scorer only when the plan already contains an ADR-0018-compliant exact declaration.

No change may be justified solely by a golden leaf or score increase.

#### Round 2 — sanitized telemetry repair

After a fresh score, an evaluator-boundary sanitizer may read per-leaf data but emits only this allowlisted
schema:

```text
schema_version: 1
feature_id: string
source_spine_sha256: lowercase SHA-256
source_score_sha256: lowercase SHA-256
categories[]: { dimension_id, total_count, deterministic_covered_count, unresolved_count }
unmapped: { total_count, deterministic_covered_count, unresolved_count }
```

`dimension_id` must be a unique exact id loaded from the source-backed `coverage_spine.json`; arbitrary
category names are forbidden. All counts are non-negative integers and reconcile within every row and
across the golden total. No labels, values, examples, evidence, judge verdicts, or free-form strings are
allowed. Leaves that cannot map to a source-backed dimension contribute only to the numeric `unmapped`
bucket. Telemetry is deterministic-lane-only so an untrusted judge cannot steer coverage authoring.

The coverage-author input boundary is a generated
`context/coverage_repair_context_round-<N>.json`. It may reference only approved primary-source paths,
reviewed capability-article paths, the source spine, and (for round 2 only) the sanitized telemetry file,
with exact byte digests. The context builder rejects golden/audit paths, score bundles, judge result or
diagnostic files, residual exports, and unapproved arbitrary files. Coverage prompts receive only the
artifacts named by that validated context; they never receive raw evaluator objects.

Round 2 fixes at most the remaining source-evidenced category gaps. There is no third coverage round.

#### Coverage-round ledger

The working ledger is `<runDir>/eval/coverage_round_ledger.json`. The final acceptance copies its exact
bytes to `docs/2026-07-14-parity-recall-residual-follow-up/coverage-round-ledger.json` and records the
SHA-256 in the acceptance document.

```text
schema_version: 1
feature_id: string
max_rounds: 2
rounds[]: {
  round, kind, status,
  context_path, context_sha256,
  telemetry_path, telemetry_sha256,
  started_at, finished_at,
  score_bundle_path, score_bundle_sha256
}
```

`round` is contiguous starting at 1. Round 1 has `kind: source-expansion` and null telemetry fields;
round 2 has `kind: telemetry-repair` and requires the prior score's sanitized telemetry path/digest.
`status` is `open`, `scored`, or `aborted`. An `open` row has null finish/score fields; `scored` requires
all finish/score fields; `aborted` requires `finished_at` and null score fields.

A round starts—and permanently consumes one of the two slots—when the validated repair context is
successfully written and the ledger row is atomically appended, before any coverage-author dispatch.
Even an aborted round counts. The builder refuses a third row, a second row while the first is open, a
round-2 context without sanitized telemetry, or any coverage-author dispatch without the matching open
ledger row. Infrastructure retries that reuse the byte-identical context remain within the same round.

### 5.5 Fresh acceptance

The execution order is fixed:

1. commit and verify the 96-row all-eligible audit;
2. land ADR 0023, bundle-version-3 contracts, and the three-trial calibration diagnostic;
3. run the calibration trials;
4. take exactly one diagnosis branch:
   - **trusted all-pass:** no fix; keep the judge-certification branch available and continue coverage;
   - **mechanical harness defect:** add a failing regression test, fix it, re-run calibration, and continue;
   - **non-mechanical failure:** record the semantic/model blocker, disable judge certification, and
     continue through the deterministic path without changing trust semantics;
5. open the round ledger and run source-backed coverage round 1;
6. score a fresh, timestamped, input-equivalent BCIN-8337 run;
7. run at most one sanitized-telemetry repair round and one final score;
8. write the dated acceptance record and update residual documentation.

The acceptance record reports raw deterministic/judge/combined recall over 96 leaves, the trusted-recall
decision path, all three calibration trials, contract identity, duplicate rate, scenario count, bytes as
a diagnostic, provisional/Figma state, and exact bundle/rubric/judge/golden versions. It contains no
scoped metric.

## 6. Data flow

```text
primary + reviewed legacy evidence
  -> capability article / resolver
  -> coverage_spine.json
  -> exhaustive drafting + compression
  -> qa_plan_final.md
  -> deterministic credit + residual judge
  -> raw 96-leaf recall

frozen snapshots + labels
  -> identical calibration replay x3
  -> contract equality + per-leaf diagnostic
  -> judge trust state

golden xmind -> review-only 96-row audit consistency test
golden xmind -X-> knowledge, spine, prompts, or coverage authoring
```

## 7. Error handling and audit rules

- The scope-audit test hard-fails on digest drift, missing/extra/duplicate leaves, non-eligible outcomes,
  broken evidence ids, or invalid approval records.
- Production code must not import or read the scope audit.
- A missing or partial calibration result stays pending only while its expected file is absent. Present
  but malformed files fail loudly.
- Missing, invalid, or mismatched dispatcher receipts make the contract invalid and the judge untrusted;
  readable agreement evidence is retained for diagnosis.
- A calibrated replay identity that differs from the main recall execution identity makes combined recall
  untrusted even when all three calibration trials pass.
- Trial contract mismatch always makes calibration untrusted, even when all agreements exceed 0.90.
- Missing calibration verdicts count as disagreements.
- Exact golden residuals never enter coverage-authoring prompts or capability sources.
- The sanitized telemetry producer fails closed on any non-allowlisted key, non-spine dimension id,
  free-form string field, judge-derived count, or count mismatch. The coverage context builder fails on
  any non-allowlisted input path.
- The round ledger fails on non-contiguous rows, illegal state fields, a third round, round-2 without
  telemetry, or context/score digest drift.
- Goldens, calibration fixtures, frozen snapshots, and byte-pinned rubric Rules 1/2/3 are protected by
  final diff guards.
- A semantic calibration failure produces a diagnostic and a new-decision requirement; it is not treated
  as a harness bug.

## 8. Testing strategy

Every production change follows red-green-refactor. Tests run from the repository root.

### 8.1 Scope audit

- exact schema and approval validation;
- golden digest, order, index, count, and set equality;
- all outcomes equal `eligible`;
- source locator/digest/excerpt and evidence-id validation;
- negative tests for missing, extra, duplicate, reordered, or non-eligible rows;
- dependency-boundary test proving production scorer, phase-2.5, prompts, and knowledge never read the
  audit.

### 8.2 Calibration and bundle v3

- three trials create six unique requests and result paths;
- manifest schema 2 emits stable request ids and the expected receipt path;
- dispatch-receipt exact schema, manifest digest, request-id set equality, route/model/settings capture,
  and missing/invalid-receipt untrusted behavior;
- recall-manifest schema 2 and its one-row receipt; canonical execution-identity equality across the main
  recall request and all six calibration requests;
- canonical contracts match across identical trials and expose route/settings drift;
- agreement is the minimum trial agreement and trust requires all three plus contract validity;
- pending, partial, omitted, malformed, duplicate, unknown, and missing-evidence cases;
- classification precedence and diagnostic counts;
- bundle v2 fixtures remain readable where compatibility is promised, while new runs emit v3;
- ADR 0023 and `CONTEXT.md` presence/semantics tests.

### 8.3 Coverage and firewall

- `object-type.axes == ["rows", "columns"]` in the real article parser;
- pure `object-type-rows` / `object-type-columns` expansion with provenance, immutability, idempotence,
  and semicolon-safe ids;
- phase-2.5 integration persists both ids and no unsuffixed duplicate;
- source provenance test rejects golden/audit/final-plan paths in capability articles and drafting inputs;
- telemetry sanitizer accepts only the exact count schema, source-spine ids, and deterministic counts;
- coverage-context tests prove only allowlisted source/spine/telemetry artifacts reach author prompts;
- round-ledger schema/state/digest tests prove what opens, closes, aborts, and consumes each of two slots.

### 8.4 Verification gates

- targeted Vitest suites for audit validation, phase 2.5, spine expansion, telemetry sanitation,
  calibration replay, diagnostics, golden-oracle wiring, and bundle serialization;
- `npm test`;
- `npm run test:bash` and corresponding direct Bash tests when present;
- module/function size and functional-purity checks from `AGENTS.md` / `CLAUDE.md`;
- explicit diff guards for golden, calibration, snapshot, and rubric files.

## 9. Acceptance criteria

1. The committed scope audit matches the pinned golden's 96 leaves exactly and marks all 96 eligible.
2. No production/drafting path reads the audit or exact golden residuals.
3. ADR 0023 and updated glossary entries define bundle v3 and three-trial all-pass calibration.
4. Three calibration trials use identical contracts; every trial reaches at least 0.90 before the judge
   lane is trusted, and the live recall judge receipt matches the calibrated execution identity.
5. Any in-plan calibration fix is backed by a failing test and proves a mechanical harness defect. Other
   causes block judge certification and require a new approved design/ADR, but deterministic coverage
   work continues unchanged.
6. A fresh phase-2.5 run persists `object-type-rows` and `object-type-columns` with provenance and no
   unsuffixed duplicate.
7. The persisted ledger proves at most two source-backed coverage rounds occurred; the second sees only
   the allowlisted deterministic telemetry and approved source context.
8. Recall is certified only when deterministic recall is at least 0.70 or trusted combined recall is at
   least 0.70. The denominator is always 96.
9. Duplicate rate remains below 5%. Size is reported as diagnostic and does not justify coverage removal.
10. No golden, calibration-label, frozen-snapshot, ADR-0018 grammar, or rubric Rules 1/2/3 drift occurs.
11. Targeted, full Vitest, and Bash gates pass from the repository root.
12. A new dated acceptance document records the result and updates `TODOS.md` and `HANDOFF.md`. A failed
    trust/recall gate remains an open residual rather than being reported complete.

## 10. Delivery decomposition

1. **Audit-only scope record** — generate, review, and validate the 96-row all-eligible JSON; add the
   production dependency firewall.
2. **ADR 0023 and bundle v3 calibration contract** — document the policy, update glossary semantics,
   implement three identical trials and contract identity with TDD.
3. **Calibration diagnostic run** — produce the three-trial matrix and classify the failure.
4. **Diagnosis branch** — all-pass continues without a fix; a demonstrated mechanical defect receives one
   TDD fix/replay; a non-mechanical failure blocks only judge certification and records the need for a new
   decision while deterministic coverage continues.
5. **Coverage round 1** — fix object-type per-axis enrichment and systematically close source-backed
   capability/spine/drafting gaps.
6. **Fresh score and optional round 2** — sanitize evaluator telemetry, perform one bounded repair, and
   score once more.
7. **Acceptance close-out** — commit evidence, retain any unresolved methodology residual, and synchronize
   `TODOS.md` and `HANDOFF.md`.

## 11. Appendix A — focused grill decisions

Approved by the operator on 2026-07-14:

1. `out-of-feature-scope` would require primary product evidence; operator-only decisions could authorize
   only a dated risk deferral.
2. Middle-position column-metric leaves remain eligible.
3. Hierarchical-sort leaves 77–81 remain eligible.
4. iOS leaves 93–94 remain eligible because consumption is affected.
5. Workstation leaves 95–96 remain eligible.
6. All previously proposed exclusions are therefore eligible; remove scoped-recall infrastructure.
7. Keep the raw 96-leaf recall target at 0.70 and treat eligible misses as coverage gaps.
8. Certify through deterministic recall alone or through a trusted combined lane.
9. Fix only mechanical calibration defects in this plan; semantic changes need a new decision.
10. Run calibration diagnosis before coverage expansion.
11. Enforce a golden-information firewall.
12. Keep a machine-readable, hash-bound 96-row review-only scope audit.
13. Authorize at most two source-backed coverage rounds.
14. Diagnostic work may complete conditionally, but the overall residual stays open until trusted recall
    passes.
15. Add ADR 0023 for the three-trial calibration policy.
16. Bump the score bundle to version 3 for calibration semantics only.

The approved eligibility grouping is:

| Golden indices | Count | Outcome |
|---|---:|---|
| 1–2 — UX/SE design | 2 | eligible |
| 3–38 — Sort Rows | 36 | eligible |
| 39–71 — Sort Columns | 33 | eligible |
| 72–81 — Hierarchical Sort | 10 | eligible |
| 82–84 — Xfunc | 3 | eligible |
| 85 — I18n | 1 | eligible |
| 86–96 — Platform | 11 | eligible |
| **Total** | **96** | **eligible** |

## 12. Follow-ups outside this design

- Diagnose the machine-local `nvm.sh` sourcing latency separately.
- Profile semantic compression only after trusted recall exists.
- Delete merged feature branches only after confirming no active session depends on them.
