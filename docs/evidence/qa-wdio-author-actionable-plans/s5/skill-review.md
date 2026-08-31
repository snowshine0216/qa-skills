# Stage 5 evidence: skill and reference reading flow

`SKILL.md` is the router. Schema lives in `references/automation-contract.md`.
Feedback semantics live in `references/halt.md`. QPO sidecar rules live in
`skills/qa-plan-orchestrator/references/automation-requirements.md`.

## When / how to act (SKILL.md)

- New runs mint v2; unfinished v1 is never upgraded in place:
  `New runs mint \`wdio-author-contract/v2\`. \`--resume\` of an unfinished v1 run stays on v1; unfinished v1 is never upgraded in place.`
- Default requirement source is the QPO sidecar, with E2E-table fallback:
  `Default requirement source is the QPO sidecar \`qa_automation_requirements.json\` next to \`--qa-plan\`, persisted as \`context/automation_requirements.json\`.`
- Feedback revises, never approves:
  `\`--plan-feedback FEEDBACK_FILE\` at \`plan-unconfirmed\` revises the plan; it never approves.`
- Author coverage receipt:
  `v2 also requires \`work/author_coverage_receipt.json\``
- Schema pointer, not a dump:
  `Schema: [references/automation-contract.md](references/automation-contract.md).`
- Feedback pointer:
  `Feedback: [references/halt.md](references/halt.md).`

SKILL.md is 174 lines. It does not contain a v2 JSON case example, `oracle_refs`,
or a `1:1 copy` extract rule as the only path.

## Schema once (automation-contract.md)

Quotes:

- `New runs mint \`wdio-author-contract/v2\`.`
- `never upgraded in place`
- `Every v2 selected case must contain a non-empty \`procedure.steps\` array of paired \`{ action, expected }\` objects.`
- Coverage dispositions: `selected_case`, `lower_level`, `deferred`, `out_of_scope`

This file does not document `--plan-feedback FEEDBACK_FILE`; halt.md owns that.

## Feedback once (halt.md)

Quotes:

- `\`--plan-feedback FEEDBACK_FILE\` revises and re-enters analyze; it never approves.`
- `Prefer the QPO sidecar \`qa_automation_requirements.json\` next to \`--qa-plan\`; an unparseable sidecar halts. Fallback when the sidecar is absent:`

No leftover v1-only instruction that the extract is the sole case source.

## QPO producer (SKILL.md + automation-requirements.md)

QPO `SKILL.md` Documentation paragraph:

> Phase 7 always emits hash-bound [`qa_automation_requirements.json`](references/automation-requirements.md) from reviewed executable scenarios for both `simplified` and `comprehensive`; the Markdown E2E table is a legacy human projection.

The reference names `plan_sha256`, dispositions `e2e_candidate` / `lower_level` /
`manual` / `deferred`, Library browser default `e2e_candidate`, and that GitHub /
CIF aliases cannot drop Library scenarios still in the reviewed plan.

## Dashboard

Seeded v2 plan-unconfirmed revision and v1 unfinished resume are rendered from
persisted artifacts only. Desktop evidence:
`docs/evidence/qa-wdio-author-actionable-plans/s5/dashboard/v2-revision-desktop.png`.
