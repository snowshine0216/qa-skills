# Frozen replay protocol v1

For one assigned trial, independently author `qa_plan_final.md` for each of the
four benchmark inputs using only:

- that feature's sanitized `inputs/feature.json`;
- the production qa-plan-orchestrator planning contracts and active knowledge
  recorded by the freeze manifest;
- general QA reasoning.

Do not read another trial's output. For the blind holdout, do not read the sealed
classification, defect keys, PR keys, expected concepts, or the three knowledge
articles listed under `active_knowledge.excluded_for_holdout`. Do not run the
evaluator because its scoring path opens the sealed classification. Withhold the
holdout feature key from plan content.

Emit a complete executable plan with concrete action/oracle checks, coordinates,
P0/P1-first proportional coverage, value-equivalence claims, feasible routing,
and no secrets. Emit `provenance.json` with the assigned trial identity, frozen
model/protocol/evidence/knowledge digests, generation settings, and the SHA-256 of
the exact sanitized plan bytes. Never tune against evaluator results.
