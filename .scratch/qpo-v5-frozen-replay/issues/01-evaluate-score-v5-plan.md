# Can plan-quality evaluate score a v5-generated plan?

Type: research
Status: resolved
Blocked by:

## Question

What identity, binding, receipts, and workspace contract does golden-backtest-v1 `evaluate` require before it will emit a Plan-quality score? Can a Dynamic-template-v5 `qa_plan_final.md` be scored in place, or must this effort mint a new campaign identity, a synthetic QPO binding, or a new evaluate seam?

Answer from the campaign code and tests, not from operator memory. Name the exact fail-closed checks that a four-call v5 run cannot satisfy today (for example a 14-phase discovery, `qpo-binding.json`, child-receipt archives, or answer-key firewall paths). State the smallest addition that would let us score v5 output against the same Golden / defect judges without writing into the existing measured golden-backtest-v1 trials.

## Answer

No. golden-backtest-v1 `evaluate` will not score a Dynamic-template-v5 `qa_plan_final.md` in place. It is a same-attempt command that first requires `qpo_completed` plus a SHA-256 Current QPO `qpo-binding.json` proving 14 terminal phases, Phase-7 `wiki_knowledge_injection`, child-receipt archives, input materialization, and a sealed workspace/receipt contract. Only then do the Golden / defect judges run, and they still fail closed on `phase_completeness` and `model_receipts`. A four-call v5 run cannot mint that binding. Scoring under `--campaign golden-backtest-v1` would also append the measured `events.jsonl` / `campaign-state.json`.

Do not mint a synthetic Current QPO binding. Smallest honest addition: a new campaign identity (isolated `output/plan-quality/<replay-id>/`) plus a reduced-generator evaluate seam that reuses the same Frozen evidence and Golden / defect judges.

Findings: `.scratch/qpo-v5-frozen-replay/research/01-evaluate-score-v5-plan.md` on branch `research/evaluate-score-v5-plan` (`2b8f85f8`).

## Comments
