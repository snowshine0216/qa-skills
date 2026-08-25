# Halt — inputs

```
HALT_REASON: inputs-unconfirmed
PHASE: inputs
EXPECTED_INPUT: --qa-plan <path to qa_plan_final.md> and --automation-user <name>
EXPECTED_OUTPUT: confirmed inputs persisted in task.json
NEXT_ACTION: bash skills/qa-wdio-author/scripts/run.sh BCED-5250 --qa-plan <qa_plan_final.md> --automation-user <name> --resume --run-id 20260824T075413Z-66199535

VALIDATOR_FAILURES:
  - --qa-plan is required (basename qa_plan_final.md; no default)
  - --automation-user is required (no default)
```
