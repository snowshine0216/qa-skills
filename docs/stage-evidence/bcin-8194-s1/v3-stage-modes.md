# BCIN-8194 Stage 1 — v3 execution-mode evidence

Generated from `stageExecutionMode.mjs` on 2026-08-03 after the Stage 1 automated gate.

| Phase | Execution mode | Expected LLM calls | Named work | Reason |
|---|---|---:|---|---|
| S4 test plan | `deterministic_projection` | 0 | `execution_contract_ingest`, `schema_digest_validation`, `manifest_freeze`, `scenario_projection` (2 campaigns, 2 checks, 2 scenarios) | Coverage-contract v3 is authoritative, so S4 validates and projects it without a planner LLM. |
| S5 review | `deterministic_integrity_review` | 0 | `rollout_mode_gate`, `frozen_manifest_integrity_gate` | Coverage-contract v3 has no editable planner prose; S5 runs rollout and frozen-manifest integrity gates. |
| S6 approval | `operator_gate_skipped` | 0 | `skip_confirm_snapshot_acceptance` with the accepted snapshot digest | `--skip-confirm` accepted the frozen v3 snapshot without soliciting operator feedback. |
| S7 object creation | `inventory_reuse_skipped` | 0 | `inventory_reuse` with `creator_calls: 0` | Inventory satisfied every required object, so this run did not dispatch a creator. |

All four rows have an explicit reason. None reports unavailable timing or implies that a missing LLM record is an error.
