# Stage 4 exact checks — reduced-generator evaluate

Captured for /stage-done on 2026-08-17.

Fixture: `skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/readReducedExactAttempt.test.mjs`

Issued path: `evaluations/BCVE-6124/unified/trial-1/attempt-1/exact.json`

Selector: `config.modelPolicy.generator === 'dynamic-template-v5'`. No campaign-id hardcode.

`checks[].name` from the issued fixture receipt:

```
feature_identity
input_digests
cutoff_isolation
jira_search_coverage
github_dispositions
plan_grammar
golden_obligation_accounting
defect_key_partition
exact_coordinates
foreign_feature_contamination
design_provenance
generator_completeness
generator_receipts
```

Eleven shared names plus `generator_completeness` and `generator_receipts`. No `phase_completeness`. No `model_receipts`.
