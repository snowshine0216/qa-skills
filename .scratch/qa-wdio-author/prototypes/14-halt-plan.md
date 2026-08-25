<!-- PROTOTYPE — throwaway halt wrapper. Ticket: What does automation_plan.md look like? -->
HALT_REASON: plan-unconfirmed
PHASE: plan
EXPECTED_INPUT: automation_plan.md
EXPECTED_OUTPUT: --approve-plan whose digest matches PLAN_DIGEST
PLAN_DIGEST: sha256:<utf-8 bytes of automation_plan.md>
NEXT_ACTION: bash skills/qa-wdio-author/scripts/run.sh BCED-5250 --resume --run-id <id> --approve-plan

`--approve-plan` has no value. It attests the bytes of `automation_plan.md` (digest above), not this wrapper. A rewrite of the plan invalidates approval and re-halts `plan-unconfirmed`.

---

# Automation plan — BCED-5250 Tracer

_(inlined copy of `automation_plan.md` so the halt is one file to read. Prototype omits the duplicate body — see `14-automation-plan.md`.)_
