# Parity recall residual follow-up — design

- **Date:** 2026-07-14
- **Status:** design approved by operator; implementation not started
- **Parent plan:** `docs/superpowers/specs/2026-07-13-parity-capability-matrix-recall-fix-plan.md`
- **Evidence:** `docs/2026-07-13-parity-recall-fix/ACCEPTANCE-RUN-2026-07-13.md` and
  `docs/2026-07-13-parity-recall-fix/MISSING-SCOPE.md`
- **Operator decision:** use a conscious scope-exclusion disposition (Thread-2 option B). Preserve
  the full golden and report both raw and scoped recall; exclusions never count as coverage.

## 1. Context and observed residual

The five-item parity-recall-fix program is complete and landed. Its BCIN-8337 acceptance run improved
combined recall from 8.3% to 49.0%, with 20/96 leaves credited deterministically and 27/96 credited by
the judge. The result remains below the 0.70 target and is not certified because calibration replay
agreement is 0.75, below the 0.90 trust threshold. Duplicate rate is 0. Size is 69,717 bytes against a
60,667-byte diagnostic ceiling.

The 49 misses are not one defect:

1. About 4–6 leaves are a normal drafting gap: `object-type` has no per-axis split, so the column-axis
   capability does not receive the same mechanical expansion as `metric-data-type`.
2. About 40 leaves are outside BCIN-8337's Library-Report column-axis feature scope or were explicitly
   risk-accepted as deferred. Counting them as ordinary misses makes the full Advanced-Sort golden a
   poor acceptance denominator for this feature slice.
3. The judge trust gate is independently failing. It is computed by a separate calibration replay over
   frozen snapshots, not by the live recall residual.

The gitignored output currently present in the main checkout is the older 2026-07-12 scalar-recall
bundle, not the 2026-07-13/14 bundle-version-2 artifact. The committed acceptance record and its drift
and verification documents are the baseline evidence. A future acceptance run must use a new,
timestamped run directory rather than treating the stale output as current or overwriting it.

## 2. Goals

- **G1 — Recover lever-eligible object-type coverage.** Expand the capability-matrix `object-type`
  dimension into row- and column-axis dimension ids using the existing mechanical expansion path.
- **G2 — Measure feature-scope recall without editing the golden.** Introduce an audited, exact-leaf
  scope-disposition fixture and compute scoped recall over eligible leaves.
- **G3 — Preserve benchmark honesty.** Keep raw recall over the full 96-leaf golden. Excluded leaves
  are neither covered nor deterministic credits; the score bundle exposes them separately.
- **G4 — Resolve trust through the calibration path that owns it.** Diagnose the separate replay and
  require repeatable agreement at or above 0.90 before reporting the judge lane as trusted.
- **G5 — Remain generic.** Scope-fixture loading, validation, and score assembly are feature-agnostic.
  BCIN-8337 is the acceptance fixture, never a hard-coded branch in scorer logic.
- **G6 — Preserve existing invariants.** Goldens, calibration labels, frozen snapshots, ADR-0018
  declaration grammar, and rubric Rules 1/2/3 remain unchanged unless a later operator-approved ADR
  explicitly versions their semantics.

## 3. Non-goals

- Do not edit, trim, regenerate, or shard `goldens/BCIN-8337.xmind`.
- Do not count exclusions as deterministic or judge-covered leaves.
- Do not silently lower the 0.90 calibration threshold.
- Do not claim that more live deterministic credits improve calibration agreement. The current replay
  is independent of the live residual.
- Do not tune fuzzy matching to paper over `object-type` / `objects type` / `metric type` / `multi-form`
  vocabulary differences. Any future alias mechanism needs its own exact, auditable contract.
- Do not solve the 12.2-second `nvm.sh` sourcing delay in this work. Track it as a separate repository-
  health item.
- Do not retune the size formula or delete unique scenarios to meet the old byte ceiling. Size remains a
  diagnostic in this program; semantic compression is a separate follow-up.
- Do not delete merged branches or perform unrelated repository cleanup as part of §B.

## 4. Decision: scoped denominator, not scope credit

Three approaches were considered:

1. **Edit or shard the golden per feature.** This produces a direct feature-sized benchmark but violates
   the established invariant that the golden xmind is an immutable source fixture.
2. **Use explicit scope dispositions.** This leaves the golden intact, records why exact leaves are not
   eligible for the feature acceptance denominator, and keeps raw breadth visible.
3. **Keep the current mechanism and lower the target.** This is operationally simple but leaves the metric
   unable to distinguish a plan defect from a deliberately narrow feature slice.

The approved approach is 2. The important semantic distinction is:

- **Coverage** answers, “Does the plan exercise this golden behavior?”
- **Eligibility** answers, “Does this behavior belong in this feature's acceptance denominator?”

An ineligible leaf is not covered. It is excluded only from the scoped denominator and remains visible in
the raw benchmark.

## 5. Architecture and boundaries

The work is divided into four independently testable units and one acceptance stage.

### 5.1 Capability-axis enrichment

**Responsibility:** ensure phase 2.5 mechanically produces `object-type-rows` and
`object-type-columns` when the capability article declares both axes.

**Inputs:** the `object-type` stanza in
`knowledge/domain/capability-matrix-advanced-sort.md` and the resolver-produced spine.

**Output:** a persisted `coverage_spine.json` with two axis-specific object-type dimensions carrying the
same values, source, status, and rationale.

**Dependencies:** the existing `parseCapabilityMatrixStanzas` and `expandPerAxisDimensions` pure
functions. The expansion algorithm is already generic; the expected implementation is primarily an
article-contract correction plus tests unless red tests expose a real algorithm defect.

**Boundary:** this unit improves drafting inputs. It does not add fuzzy deterministic-credit aliases.
The scorer may still leave semantically named object-type leaves to the judge.

### 5.2 Scope-disposition fixture and validator

**Responsibility:** provide immutable, auditable eligibility decisions for a feature/golden pair.

**Location:** `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/scopes/<FEATURE>.scope.json`.

**Schema:**

```json
{
  "schema_version": 1,
  "feature_id": "BCIN-8337",
  "golden_sha256": "25868a310de653e430063f347682e38e9b0ffe665c17a2b631ecba6d6124da6a",
  "decision": "scoped-denominator",
  "approved_on": "2026-07-14",
  "dispositions": [
    {
      "leaf": "Sort Rows > grid structure > attr in row, metric in col > only metric in col > sort by list: all attrs and metrics",
      "disposition": "out-of-feature-scope",
      "reason": "BCIN-8337 owns Library-Report column-axis metric sorting; this row-axis behavior is regression-containment scope",
      "evidence": "docs/2026-07-13-parity-recall-fix/MISSING-SCOPE.md §Thread 2"
    }
  ]
}
```

The concrete row above demonstrates the schema and current golden binding. The implementation fixture
contains the complete operator-approved set, not just this example.

Allowed disposition values are:

- `out-of-feature-scope` — the feature does not own the behavior;
- `risk-accepted-deferred` — the behavior belongs to the broader capability but was explicitly reviewed
  and deferred for this acceptance.

The validator is pure after fixture/golden loading. It hard-fails when:

- the feature id or golden checksum does not match;
- a disposition leaf is absent from the loaded golden;
- the same leaf appears more than once;
- a disposition enum is unknown;
- reason or evidence is empty;
- the fixture is malformed.

There is no auto-generated fallback for an invalid fixture. A missing fixture is legal and means scoped
recall equals raw recall. Dynamic, plan-authored scope exclusions are forbidden because they would let the
system optimize its own denominator.

### 5.3 Raw and scoped recall assembly

**Responsibility:** add a scoped view without breaking the existing raw bundle semantics.

The current top-level raw fields remain stable:

```text
recall.total_golden_leaves
recall.deterministic_covered
recall.judge_covered
recall.residual_count
recall.deterministic
recall.judge
recall.combined
```

Bundle version 3 adds:

```text
recall.scoped.eligible_leaves
recall.scoped.excluded_leaves
recall.scoped.deterministic_covered
recall.scoped.judge_covered
recall.scoped.deterministic
recall.scoped.judge
recall.scoped.combined
scope.fixture
scope.golden_sha256
scope.dispositions[]
```

The first version continues sending the complete post-deterministic residual to the judge. Scoped recall
is assembled after verdict intersection by filtering the raw `perLeaf` union against the validated exact-
leaf disposition set. This preserves raw-run comparability: a covered out-of-scope leaf can still improve
raw recall, while the scoped view ignores it in both numerator and denominator.

For scoped recall:

```text
eligible = total golden leaves - valid disposition leaves
deterministic covered = deterministic credits whose leaves are eligible
judge covered = covered judge verdicts whose leaves are eligible
combined = (eligible deterministic covered + eligible judge covered) / eligible
```

If `eligible` is zero, scoring hard-fails rather than emitting an undefined or trivially perfect result.
If no scope fixture exists, `recall.scoped` is still emitted and equals the raw values, with zero excluded
leaves. Exclusions never appear in `deterministicCredits` unless the plan independently and legitimately
covers them; the disposition itself cannot mint a credit.

### 5.4 Calibration replay diagnosis

**Responsibility:** determine why the separately replayed judge agrees with only 18 of 24 hand labels and
select a fix in the component that actually owns the failure.

The current architecture is preserved initially:

- calibration uses the committed frozen plan snapshots and full labeled sets;
- the replay is separate from the current plan and its deterministic residual;
- `judgeAgreement` compares exact leaf keys and retains the 0.90 threshold;
- missing verdicts remain disagreements;
- covered verdicts require non-empty evidence.

Diagnosis runs the identical replay three times with the same model id, rubric version, frozen snapshots,
and labels. It produces a per-leaf matrix classifying disagreements as:

- stable semantic disagreement;
- run-to-run judge variance;
- omitted or malformed verdict;
- invalid/missing quoted evidence;
- harness/result-intersection defect.

The result determines the next design decision:

- **Harness defect:** fix with TDD without changing rubric or labels.
- **Model variance:** pin a judge route that can reproduce the contract or propose a versioned consensus
  policy. The score must continue recording the exact model/policy identity.
- **Rubric ambiguity:** propose rubric v4 and a new ADR. Do not edit byte-pinned v3 in place.
- **Mechanical leaf eligible for deterministic certification:** propose a hybrid trust design in a new
  ADR. Continue reporting the original judge-only agreement; do not relabel it as improved.
- **Fixture/label concern:** stop for operator review. Frozen labels are not silently changed.

The trust gate passes only when three consecutive identical-contract replays each reach agreement >= 0.90.
Otherwise the acceptance result remains `untrusted`, even if scoped recall exceeds 0.70.

### 5.5 Fresh acceptance stage

**Responsibility:** prove the combined behavior once the three functional units are green.

The acceptance run uses a new timestamped run directory and the same input-equivalence protocol as the
2026-07-13/14 run. Before scoring it positively asserts `task.drafting_mode == "exhaustive"` and verifies
the phase-4c artifact exists. An environment flag alone is insufficient evidence.

The resulting committed acceptance record reports:

- raw deterministic, judge, and combined recall over 96 leaves;
- scoped deterministic, judge, and combined recall over the locked eligible denominator;
- every disposition grouped by reason and evidence;
- calibration agreement from each of the three replay trials and final trust state;
- duplicate rate;
- scenario count and bytes as diagnostics;
- provisional/Figma state without fabricated evidence;
- exact scorer bundle, rubric, judge, scope-fixture, and golden checksum versions.

## 6. Data flow

```text
capability article
  -> phase 2.5 mechanical axis expansion
  -> coverage_spine.json
  -> exhaustive drafting and compression
  -> qa_plan_final.md

golden xmind ------------------------------+
  -> exact leaves                          |
  -> raw deterministic credits             |
  -> complete residual judge verdicts      |
                                             +-> raw recall
scope fixture -> validation -> exclusion set +-> scoped recall

frozen snapshots + calibration labels
  -> separate replay judge x3
  -> per-leaf disagreement matrix
  -> trust state
```

The main score and calibration replay share judge/rubric identity but do not share denominators or verdict
sets. The scoped metric does not feed calibration.

## 7. Error handling and audit rules

- Unknown or stale scope fixtures fail loudly before a score is accepted.
- Scope fixture errors never degrade to “no exclusions.”
- Judge verdicts outside the raw residual continue to be dropped, recorded, and warned about.
- Missing eligible judge verdicts continue to create a leaf-count mismatch and count as uncovered.
- Scope filtering uses exact path-qualified strings only.
- Raw and scoped counts must reconcile mechanically:
  - `eligible + excluded == total`;
  - scoped covered counts never exceed their corresponding raw counts;
  - no disposition can enter the covered numerator by itself.
- Every acceptance document reports `untrusted` whenever the replay gate fails; no clean combined number
  is presented without its deterministic/judge split and trust state.
- Goldens, calibration fixtures, and byte-pinned prompt regions are protected by diff guards in the final
  verification step.

## 8. Testing strategy (TDD mandatory)

Every production change follows red-green-refactor. Tests run from the repository root.

### 8.1 Capability-axis enrichment

1. Red: the real article parser expects `object-type.axes == ["rows", "columns"]`.
2. Red: pure expansion expects `object-type-rows` and `object-type-columns`, value/source/rationale
   preservation, semicolon-safe ids, immutability, and idempotence.
3. Red: phase-2.5 integration expects both ids persisted in `coverage_spine.json`.
4. Red: downstream coverage/drafting fixture proves column-axis object-type rows cannot silently collapse
   back to one unsuffixed dimension.
5. Green: make the smallest article/implementation change needed.

### 8.2 Scope fixture and scoped recall

Pure unit tests cover:

- valid exact-leaf fixture;
- missing fixture -> raw/scoped equality;
- wrong checksum, wrong feature, unknown leaf, duplicate leaf, invalid enum, empty reason/evidence;
- zero eligible leaves;
- a covered excluded leaf affects raw recall but not scoped recall;
- an uncovered excluded leaf does not penalize scoped recall;
- deterministic and judge covered counts are filtered independently;
- no disposition-created credit;
- input arrays/records are not mutated.

I/O and wiring tests cover:

- fixture loading by generic feature id;
- bundle-version-3 serialization;
- backward compatibility of existing raw fields;
- manifest/result resume behavior;
- score reconciliation and exact fixture/checksum audit fields.

### 8.3 Calibration diagnosis

- Existing synthetic agreement, negative-control, omission, and evidence tests remain green.
- Add a deterministic comparison utility test that produces the three-run per-leaf classification matrix.
- Any harness fix receives a failing regression test using committed-format temporary fixtures before code.
- No test is allowed to pass by lowering the threshold or changing expected hand labels.

### 8.4 Verification gates

- Targeted Vitest suites for phase 2.5, spine expansion, golden-oracle deterministic credit, recall assembly,
  scope validation, calibration replay, and wiring.
- `npm test` from the repository root.
- Corresponding Bash tests, including `npm run test:bash` / direct test scripts required by the repository.
- Diff guard proving no changes under golden xmind, calibration JSON, frozen snapshot, or byte-pinned prompt
  regions unless a separately approved ADR explicitly authorizes them.

## 9. Acceptance criteria

1. A fresh BCIN-8337 phase-2.5 run persists `object-type-rows` and `object-type-columns`, with values and
   provenance preserved and no unsuffixed duplicate.
2. The scope fixture validates against the exact 96-leaf golden and contains no unknown, duplicate, or
   unjustified disposition.
3. Bundle version 3 preserves raw split recall and adds a mechanically reconcilable scoped split.
4. Exclusions never count as covered and every excluded leaf remains auditable in the bundle.
5. Scoped combined recall is >= 0.70 on the locked eligible denominator. Raw recall is still reported,
   regardless of whether it reaches 0.70.
6. Calibration replay reaches >= 0.90 in each of three consecutive identical-contract trials before the
   judge lane is called trusted. Otherwise the result is shipped honestly as `untrusted` with the mismatch
   matrix attached.
7. Duplicate rate remains below 5%.
8. Size is reported as a diagnostic. No unique coverage is removed solely to reach 60,667 bytes.
9. No golden, calibration-label, frozen-snapshot, ADR-0018 grammar, or rubric Rule 1/2/3 drift occurs.
10. Targeted tests, full Vitest, and Bash gates pass from the repository root, with any `nvm.sh` environment
    timeout clearly separated from product regressions.
11. A new dated acceptance document records raw/scoped/trust/duplicate/size results and updates the residual
    status in `TODOS.md` and `HANDOFF.md`.

## 10. Delivery decomposition

The implementation plan should split this design into reviewable items:

1. **Object-type per-axis enrichment** — article contract, red tests, phase-2.5 persistence proof.
2. **Scope fixture and validation** — schema, generic loader, exact-leaf/checksum validation, BCIN-8337
   disposition fixture.
3. **Bundle v3 scoped recall** — pure assembly, raw compatibility, wiring and audit fields.
4. **Calibration replay investigation and owned fix** — three-run evidence first; implementation scope is
   selected only after the mismatch class is known.
5. **Fresh acceptance and close-out** — one timestamped run, verification, committed evidence, residual
   documentation.

Items 1–3 may be planned immediately. Item 4 is deliberately evidence-gated: the implementation plan must
specify the diagnostic task in full but cannot invent a calibration fix before the three-run mismatch matrix
exists. Item 5 depends on all preceding gates.

## 11. Follow-ups outside this design

- Diagnose the machine-local `nvm.sh` sourcing latency and decide whether skill launchers can safely avoid
  repeated initialization when the active Node version already satisfies `.nvmrc`.
- Profile semantic compression only after trusted scoped recall exists; either recover the size ceiling
  without recall loss or formally retain size as diagnostic-only.
- Delete the merged `autodev/parity-recall-fix-feature` branches after confirming no active session needs
  them.
