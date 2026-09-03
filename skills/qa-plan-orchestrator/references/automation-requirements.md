# Automation requirements sidecar

Phase 7 always emits `qa_automation_requirements.json` next to
`qa_plan_final.md` for both `simplified` and `comprehensive` generators. The
sidecar is the machine authority for what the reviewed final plan says is in
scope for automation. The Markdown `### E2e-coverage suggestions` table remains
a legacy human projection, not the consumer contract.

## Envelope

Version `qa-automation-requirements/v2`. Exact top-level keys:

- `version`
- `feature_id`
- `plan_sha256` — SHA-256 hex digest of the exact promoted `qa_plan_final.md` bytes
- `clarification_sha256` — SHA-256 hex digest of the published `qa_clarification_closure.json` claims
- `requirements`

Promotion is fail-closed: Phase 7 refuses to write `qa_plan_final.md` or the
sidecar when validation fails.

## Requirements

Every executable in-scope scenario from the reviewed final plan becomes exactly
one requirement. Keys: `id`, `source`, `priority`, `targets`, `iterates`,
`fixture_refs`, `steps`, `disposition`.

`id` is a canonical `req_<8-hex>` semantic id. `source` names `scenario_id`,
`title`, and `references` (at least `qa_plan_final.md#<scenario-id>`).
`targets` are `{ surface, mode }` rows. `steps` are paired `{ action, expected, claim_keys }`. Covering steps carry exactly one `claim_key`; setup/cleanup/precondition steps use `[]`.
Library targets must be a registered surface/mode pair; mode `—` and unregistered
surfaces such as `Library 26.09` fail closed.

## Dispositions

Exactly one of:

| `kind` | When |
|---|---|
| `e2e_candidate` | Default for a Library browser scenario (`route` browser). `qa-wdio-author` v2 must reconcile every such row. |
| `lower_level` | API or other non-browser route with evidence. |
| `manual` | Declared or escalated manual route with evidence. |
| `deferred` | Explicit deferral with evidence. |

A Library browser scenario defaults to `e2e_candidate`. GitHub-derived Change-impact
(CIF) rows and GitHub aliases cannot drop, erase, or re-disposition a Library
scenario that still exists in the reviewed plan. The projector reads only
`executionScenariosFromPlan` of the final-plan bytes; it has no `cifFindings` /
`githubRows` input.

Fail-closed cases include: an executable scenario disappearing, a Library target
that is not a registered surface/mode pair, a browser candidate with no paired
action/oracle, or a disposition that lacks evidence.
