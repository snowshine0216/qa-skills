# BCIN-8194 evidence_schema v3 implementation findings

## Outcome

The evidence-schema v3 rollout is implemented for the BCIN-8194 run. All 13 manual gates now
carry typed, uniquely identified schemas while retaining their original operator instructions.
The pure close validator accepts legacy strings only during the transition policy, enforces the
typed-only cutoff, and returns explicit failures for missing fields, unresolved artifacts, failed
assertions, and missing redaction proof.

The four scope pilots pass. The legacy-cutover, unresolved-artifact, and missing-redaction-proof
negative cases fail as intended. The regenerated dashboard report is current, provenance agrees,
and L2 exposes the evidence-schema gate outcomes on the real phase-7 attempt.

## Implemented

- Added the v3 contract and close validation in
  `skills/qa-plan-orchestrator/scripts/lib/execution/executionManualGateSchema.mjs`.
- Added explicit typed-schema diagnostics to execution-contract validation.
- Preserved string-only contracts for one transition cycle.
- Added typed-gate `evidence_instructions` and deterministic per-campaign `schema_id` and `route_id`
  materialization in the execution contract builder.
- Added TDD coverage for transition behavior, malformed schema handling, successful closure,
  unresolved artifacts, failed assertions, missing redaction proof, and builder materialization.
- Added the standalone JSON Schema artifact at `docs/plans/qpo-evidence-schema-enhance/evidence_schema_v3.json`.
- Backfilled 8 mobile, 3 Workstation, 1 API, and 1 general gate in both copies of the finalized run.
- Added machine-readable pilot and negative-case diagnostics and regenerated both `run_report.json`
  files with the registered QA pipeline.

## Automated verification

| Check | Result | Evidence |
|---|---|---|
| A1 | PASS | 17 `evidence_schema` occurrences in the source run tree; 13 gates required. |
| A2 | PASS | All 6 JSON code blocks in the proposal parsed successfully. |
| A3 | PASS | `evidence_schema_v3.json` parsed successfully; `/tmp/evidence_schema_v3.json` printed `ok`. |
| A4 | PASS | Actual contract contains 13/13 non-empty `required_fields` arrays. |
| A5 | PASS | 13/13 gates have redaction rules; every required artifact has a redaction profile; every rule declares `proof_required`. |
| A6 | PASS | Dashboard API served `source: on_disk`, matching `generated_at`, and provenance agreement. |
| A7 | PASS | Report and L2 phase projection both expose evidence-schema issue summaries on `phase7::1`. |

Additional checks:

- Focused execution suites: 4 files, 81 tests passed.
- Contract validation: the backfilled `qa_execution_contract.json` returned `{ ok: true, failures: [] }`.
- Pilot diagnostics: 13/13 typed gates valid, 13/13 instructions preserved, 4/4 scope pilots passed.
- Negative diagnostics: legacy after cutoff, unresolved artifact reference, and missing redaction proof all failed with explicit reasons.
- Changed source module sizes: 184, 177, and 77 lines, all below the 200-line target.
- Isolation gate: 12 suites passed.
- Bash gate: 133 tests passed.
- Cleanup gate: 13 tests passed.

## Eyeball verification

| Check | Result | Finding |
|---|---|---|
| E1 | PASS | Every real gate contains readable `evidence_instructions` plus a typed `evidence_schema`. |
| E2 | PASS | Transition accepts legacy only before cutoff; BCIN-8194 is typed-only from 2026-08-02. |
| E3 | PASS | Scope counts match the plan exactly: mobile 8, Workstation 3, API 1, general 1. |
| E4 | PASS | Credentials, tokens, email addresses, and recipient identifiers each have an explicit action and required proof. |
| E5 | PASS | Schema, validator, four-scope pilot, and typed-only cutover were applied in reversible order. |
| E6 | PASS | API headline and phase rows include evidence-schema outcomes with no stale report source. |
| E7 | PASS with wording correction | L2 shows `committed report`, `With errors`, phase-7 gate failures, 14 errors, 7 gate failures, and `pass - 0 violations`. Expected negative pilots are historical gate failures, not outstanding completeness violations. |

Browser evidence:

- `output/qa-plan-orchestrator/BCIN-8194/runs/20260801T141339Z-01c904e5/context/dashboard-evidence/evidence-schema-v3-l2.png`
- Playwright snapshot: `.playwright-cli/page-2026-08-02T00-06-50-939Z.yml`

## Findings and corrections

1. The partial validator shadowed its path helper with an array key and could throw while checking
   required arrays. The functional validator replacement removes that mutation-based collector.
2. There was no existing manual-gate close service. The implementation therefore adds a pure close
   validation boundary with all evidence and artifact availability supplied explicitly by the caller.
3. Route-level assignments could only repeat one schema ID across all gates. The builder now
   materializes route templates into unique per-campaign schema and route IDs.
4. Original A4 counted `required_fields` in the proposal, which contains one canonical full schema,
   not 13 expanded gates. The blocking check was corrected to inspect the actual execution contract.
5. Original A6/A7 omitted the registered QA pipeline and hard-coded port 4318, which was already
   serving another checkout. Verification used the registered pipeline and isolated port 4328.
6. Initial diagnostic gate records used nonexistent `phase7::2`, so L2 counted but did not render
   them under an attempt. They were rebound to the real `phase7::1` before final report generation.
7. Original E7 asked for evidence-schema completeness violations while also expecting a successful
   finalized run. Expected negative pilot results are correctly shown as historical gate failures;
   completeness remains `pass - 0 violations`.
8. Playwright CLI warned that the installed `.claude` and `.agents` skill metadata is older than the
   CLI version. Browser execution still succeeded; upgrading those global skills is outside this work.

## Full-suite residual

`npm test` did not pass because one unrelated existing regression guard fails deterministically:

```text
skills/qa-plan-orchestrator/scripts/test/spawnAgents.test.mjs
does NOT throw OrchestratorSpawnSignal when SPAWN_BRIDGE is not orchestrator
```

The isolated rerun also failed with `SPAWN_BRIDGE` unset. Totals were 16,874 passed, 1 failed, and
12 skipped across 16,889 tests. None of the evidence-schema files are imported by that failing test;
the focused evidence-schema and execution-contract suites remain green.

## Run artifacts

Tracked artifacts:

- `docs/plans/qpo-evidence-schema-enhance/evidence-schema-review-implementation-plan.md`
- `docs/plans/qpo-evidence-schema-enhance/evidence-schema-review-proposal.md`
- `docs/plans/qpo-evidence-schema-enhance/evidence-schema-review-findings.md`
- `docs/plans/qpo-evidence-schema-enhance/evidence_schema_v3.json`

Run artifacts exist in both locations:

- `/Users/xuyin/.codex/worktrees/74fd/qa-skills/output/qa-plan-orchestrator/BCIN-8194/runs/20260801T141339Z-01c904e5`
- `/Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator/BCIN-8194/runs/20260801T141339Z-01c904e5`

Key run files are `qa_execution_contract.json`,
`context/execution_gate_assignments_BCIN-8194.json`,
`context/evidence_schema_validation_BCIN-8194.json`, `trace.jsonl`, and `run_report.json`.
