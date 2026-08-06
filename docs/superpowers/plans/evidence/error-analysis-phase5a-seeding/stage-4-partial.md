# Stage 4 partial verification — harness + resume hotfix

**Date:** 2026-08-06  
**Branch tip:** `fc3aa440`  
**Status:** Code Approved (SDD); live milestone NOT complete

## Delivered

| Item | Evidence |
|---|---|
| Stage 3 resume P0 hotfix | `18e1ec14` + `.superpowers/sdd/hotfix-*.log` |
| Experiment harness | `skills/qa-plan-orchestrator/benchmarks/phase5a-review-seed/` |
| Attestation / opaque id / fixture assert / wall-time harden | `fc3aa440` |
| S4-A1 / A2 / A4 | `.superpowers/sdd/s4-a{1,2,4}-fix.log` |
| Production unset→true | **NOT flipped** (verify incomplete) |

## Blocked

| Item | Reason |
|---|---|
| S4-A3 verify exit 0 | Experiment incomplete — needs outer-agent SPAWN_MANIFEST fills for 8 executions |
| S4-E1..E3 eyeball | No completed treatment runs |
| Production default flip | Gated on verify |

## Resume

```bash
export PHASE5A_EXPERIMENT_MODEL=<attested-model>
node skills/qa-plan-orchestrator/benchmarks/phase5a-review-seed/run.mjs prepare \
  --experiment-id bcin-8194-phase5a-seed-20260806 --source-root <main-repo>
# loop: next → fill SPAWN_MANIFEST via orchestrator → complete → next …
node …/run.mjs verify --experiment-id bcin-8194-phase5a-seed-20260806
# only then: TDD-flip production unset default to true
```

Experiment state (main checkout):  
`output/eval-harness/phase5a-review-seed/bcin-8194-phase5a-seed-20260806/`
