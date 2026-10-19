# Track B uses a new golden shard, separate from the defect-recall benchmark

Status: accepted (owner approval 2026-10-19, T11 package). Spec: qa-progress spec v1.1 (amends #986).

The existing `qa-plan-orchestrator/benchmarks/defect-recall` corpus uses four roles, a sealed holdout and a 0.90 judge-calibration gate, and is blocked on an independent architect's adjudication. Track B builds a **new one-feature-area Library shard**: 15–30 human-found defects from the last 1–2 releases that reproduce on a fixed deployable build, with per-defect exposing scenarios. Settings:
- plans are cached once per model;
- only the golden scenarios execute, k = 3 per scenario;
- each miss gets exactly one attribution: *not planned / planned but not caught / caught*;
- end-to-end recall = plan recall × execution recall;
- the LLM judge is trusted only at Cohen's kappa ≥ 0.8 on 30 hand-labelled cases (a roadmap validity gate, not a performance target).

The shard lives in its own benchmark folder, and the defect-recall corpus is not modified or read for scoring.
- **Why:** the owner's choice; it gives an independent baseline without inheriting the sealed-holdout governance.
