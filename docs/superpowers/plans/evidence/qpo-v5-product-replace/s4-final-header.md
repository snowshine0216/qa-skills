# Stage 4 eyeball — promoted header, no sidecar

Captured 2026-08-18 during `/stage-done` by running:

```bash
npx vitest run skills/qa-plan-orchestrator/scripts/test/generator/simplifiedConsume.test.mjs --disable-console-intercept
```

The fixture `runDir` is a vitest tmpdir and is deleted in `afterEach`. The listing below is stdout from `promotes a 4.5 draft to a headered final, writes latest, and emits no sidecar` before cleanup. That case stamps `generator: simplified`, promotes `drafts/qa_plan_phase4_5_r1.md`, and plants a `coverage_ledger_*.json` with `risk_vectors[]` so a missing sidecar is a skip, not an empty-ledger no-op.

```
STAGE4_FINAL_PATH=/var/folders/q8/l671j9ws635cvgzy3svvtgmcx2crw6/T/simplified-consume-F7w5f8/output/qa-plan-orchestrator/BCIN-9001/runs/20260818T000000Z-s4consume/qa_plan_final.md
STAGE4_FINAL_HEADER=# Feature QA Plan — BCIN-9001

| Field | Value |
| --- | --- |
| Feature ID | BCIN-9001 |
| Jira | https://strategyagile.atlassian.net/browse/BCIN-9001 |
| Plan Generated | 2026-08-18T05:57:38.876Z |
Feature QA Plan
- EndToEnd
    * <P1> scenario one

## Pre-Requisites

No additional fixtures required.

STAGE4_SIDECAR_EXISTS=false
PHASE_7_LATEST_POINTER: BCIN-9001/latest -> 20260818T000000Z-s4consume
```

The Jira row is existing `buildFinalPlanHeader` behavior when `JIRA_BASE_URL` is set in the test environment. The same suite's comprehensive consume case still logged `PHASE_7_COMPLETE_EXECUTION_CONTRACT`.

## What good looks like

- Production metadata header: `# Feature QA Plan — <id>` plus `| Field | Value |` with Feature ID and Plan Generated.
- LLM leading H1 stripped (`LLM-generated title` is not in the body).
- No `qa_execution_contract.json` beside the final on `simplified`, even with risk machinery present.
- Managed-dir `latest` points at the consume run id.
