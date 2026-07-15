# Judge trust requires three identical calibration trials that all pass 0.90 and a live recall whose execution identity matches the calibrated one

## Status

Accepted — 2026-07-14. Supersedes the single-replay trust gate of [ADR 0017](0017-golden-oracle-calibration-pinned-to-frozen-plan-snapshot-separate-replay-judge.md) for the trust decision only; it does not change the pinned-snapshot / separate-replay architecture, the frozen labels, rubric Rules 1/2/3, or the [ADR 0022](0022-deterministic-oracle-credit-trusted-by-construction-and-bundle-version-comparability.md) deterministic-credit lane. Extends the bundle-version comparability key of ADR 0022 to `bundle_version: 3`.

## Context

The 2026-07-13 BCIN-8337 acceptance run lifted combined recall from 8.3% to 49.0% but was **not certified**: the single calibration replay agreed with only 18/24 hand labels (0.75), below the 0.90 trust threshold. A single replay is not enough to distinguish a genuinely mis-calibrated judge from a one-off sampling wobble, and it says nothing about whether the *live* recall judge that produced the 27 judge-credited leaves ran under the same provider/model/settings that the calibration measured. A judge can pass calibration on one model and then be dispatched for recall on another; the old gate could not detect that.

Two independent problems had to be separated:

1. **Judge-trust repeatability.** One replay is a point estimate. Trust needs replication.
2. **Execution-identity binding.** The trust measured during calibration only transfers to combined recall if the recall judge's *resolved* execution identity is the same one that was calibrated.

The full golden remains 96 leaves; all are eligible (operator grill, 2026-07-14). There is **no scoped-recall metric, exclusion set, or filtered denominator** — see the design's Appendix A. This ADR is about *trust*, not *scope*.

## Decision

**1. Three identical calibration trials, all-pass at 0.90.** Each calibration run dispatches six requests — the feature calibration set and the rule-3 certification set, once per trial — with the stable request ids `trial-1-feature`, `trial-1-rule3`, `trial-2-feature`, `trial-2-rule3`, `trial-3-feature`, and `trial-3-rule3`. `calibration.replay_trusted` is true only when the three trials share one valid canonical contract **and every trial agreement is `>= 0.90`**. `calibration.agreement` is the **minimum** of the three trial agreements (worst-case, never an average). `calibration.policy_version = "three-trial-all-pass-v1"`, `calibration.threshold = 0.90`.

**2. Canonical resolved execution identity, bound by dispatcher receipts.** The component that fulfills a manifest writes a dispatcher-owned receipt sidecar (`eval/golden_oracle_calibration_dispatch_receipt.json`, and `eval/golden_oracle_recall_dispatch_receipt.json` for the main recall whose sole request id is `recall-main`). A receipt row is `{ request_id, provider_route, resolved_model_id, inference_settings }`; the receipt also carries `manifest_sha256`. A canonical **execution identity** is exactly `{provider_route, resolved_model_id, inference_settings}` under recursively-sorted-key canonical JSON. All six calibration requests must share one identity; `calibration.trusted = replay_trusted && recall_execution_matches`, where `recall_execution_matches` compares the `recall-main` receipt's identity to the calibrated identity. A missing, invalid, or mismatched receipt keeps the raw judge/combined numbers readable but marks them **untrusted**.

**3. Bundle version 3 — calibration semantics only.** New score bundles emit `bundle_version: 3` solely to carry the three-trial calibration contract (`agreement`, `replay_trusted`, `trusted`, `contract_sha256`, `contract_valid`, `contract_errors[]`, `trials[]`, `recall_execution_sha256`, `recall_execution_matches`, `policy_version`, `threshold`). **v3 is not a scoped-recall version.** The `recall` shape stays split over the full 96-leaf raw denominator exactly as in v2 (`deterministic`, `judge`, `combined = (deterministic_covered + judge_covered) / 96`). Comparability key extends to `(bundle_version, rubric_version, judge_model_id, calibration.policy_version, calibration.contract_sha256, calibration.recall_execution_sha256)`.

**4. Deterministic acceptance is independent of judge trust.** Recall is certified when either `recall.deterministic >= 0.70` **or** (`calibration.trusted == true` and `recall.combined >= 0.70`). The deterministic path passes **regardless of the judge**: an untrusted judge contribution can never push the plan across 0.70, and a calibration failure never blocks the deterministic lane.

**5. Diagnostic-first branching.** The calibration diagnosis runs before coverage expansion (diagnosis-first): no coverage round opens until the per-leaf diagnostic exists. That diagnostic classifies each disagreement, and exactly one branch is taken: all-pass (no fix), a proven mechanical harness defect (one TDD fix + re-run), or a non-mechanical model/semantic/label/rubric failure (record the blocker, disable judge certification, continue the deterministic coverage path — no policy/label/rubric change here). A non-mechanical failure requires a new operator-approved design/ADR; it is never treated as a harness bug.

**6. Golden-information firewall.** The golden xmind, the review-only scope audit, the score bundle, judge output, and exact residual leaf paths may be read only by evaluator/test-only code — never by capability-article authors, resolver/drafting prompts, or coverage-repair contexts. Coverage authoring sees only allowlisted primary sources, reviewed capability articles, the source spine, and (round 2) sanitized deterministic-only dimension telemetry.

## Alternatives considered

- **Keep the single replay, lower the threshold.** Rejected: hides mis-calibration; a point estimate cannot separate a bad judge from sampling noise, and lowering 0.90 relabels trust by fiat.
- **Average the trial agreements.** Rejected: an average lets one strong trial mask a weak one; the minimum is the honest worst-case for a trust gate.
- **Trust calibration without binding execution identity.** Rejected: calibration on model A does not certify a recall judged by model B; the receipt binding is the whole point of item 2.
- **Model-consensus or hybrid trust.** Rejected here: that is a semantic policy change requiring its own operator-approved design/ADR; this ADR only replicates and binds the existing gate.

## Consequences a future reader needs

- A run is **pending** (`calibration` and `untrusted` are `null`) until all six calibration result files exist. After the six results but before the `recall-main` result/receipt, `recall_execution_sha256`, `recall_execution_matches`, `calibration.trusted`, and `untrusted` stay `null`; trial agreement is already visible.
- Trial contract mismatch makes calibration untrusted **even when all three agreements exceed 0.90**. Any drift in requested/resolved model, provider route, inference settings, prompt, rubric digest, label set, or snapshot invalidates the common contract.
- Missing calibration verdicts count as **disagreements**, not pending. Present-but-malformed result files fail loudly.
- The deterministic lane can certify BCIN-8337 while the judge-calibration methodology residual stays **open** — that is a legitimate, honest terminal state, not a failure to finish.

## Compatibility

- `bundle_version: 2` (split recall) and the implicit `v1` scalar-recall bundle remain **historical inputs only**. A v3 reader must not reinterpret a v2 bundle as carrying three-trial/execution-identity trust — v2 has neither field. Old bundles are read for history, never diffed across the version boundary.
- Frozen calibration labels, the pinned plan snapshot, rubric Rules 1/2/3, ADR-0018 declaration grammar, and the golden xmind are unchanged and diff-guarded.

## Rollback

Trust semantics live entirely on the bundle and the receipt sidecars; no fixture is mutated. To roll back, stop emitting `bundle_version: 3` and revert the scorer to the single-replay ADR-0017 gate — historical v2/v3 bundles remain readable because comparability is version-keyed. No golden, label, snapshot, or rubric change is involved, so rollback cannot corrupt evidence.
