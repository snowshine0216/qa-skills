# Docs Governance

## Docs Freshness

| File | Role | Owner trigger |
| --- | --- | --- |
| `SKILL.md` | operator workflow entrypoint: phase sequence, CLI, high-level artifacts | any phase, CLI or artifact change |
| `references/*.md` | detailed active contracts (writer, reviewer, schema, benchmark) | any write or review rule change |
| `templates/qa-plan-template.md` | output scaffold | any section or shape change |
| `../../CONTEXT.md` | shared vocabulary and summaries | any terminology change |
| `../../docs/adr/*.md` | decisions and dated amendments | any decision change |

Every file named above exists.

## Owners removed 2026-07-19

The freshness table and ownership model previously assigned ownership to three
files that do not exist in this package: a top-level runtime/artifact contract,
a hard planning contract under `references/`, and an `evals` manifest. The
governance model therefore pointed at nothing and could not be satisfied.

They were removed rather than recreated. No consumer requires those names, and
restoring duplicate contract files merely to satisfy stale prose would
reintroduce the split-authority problem this document exists to prevent
(drift-remediation plan §1.2). Their responsibilities are covered by the owners
listed above: runtime and artifact detail by `references/*.md`, planning rules by
the phase contracts, and behavior checks by the executable test suites.

## Active vs Archive

Active governance and benchmark reference material for this skill lives under `references/*.md` (including `docs-governance.md`, validator guides, and qa-plan benchmark specs).

`docs/` holds long-form design notes that are not phase contracts (for example supporting-artifact design). Historical plans, prior reviews, and superseded implementation summaries belong in `docs/archive/` or must be explicitly marked `Superseded`.

Dated plans under `docs/<date>-<topic>/` record implementation history and
evidence. They are not active runtime authority: when a plan and an active
contract disagree, the contract wins and the plan stays as history.

## Update Rule

Any future change to plan structure, write instructions, review instructions, runtime state, or validators is incomplete unless the matching docs are updated in the same change.

## Ownership model

- `SKILL.md` owns the operator workflow: phase sequence, CLI surface, and high-level artifacts.
- `references/*.md` own the detailed active contracts — writer, reviewer, schema, runtime and artifact detail, governance (`references/docs-governance.md`), and benchmark specification docs.
- `../../CONTEXT.md` (repository root) owns shared vocabulary and summaries, not independent behavior.
- `../../docs/adr/*.md` (repository root) own decisions. Corrections are appended as dated amendments; historical rationale is never rewritten in place.
- `docs/*.md` (non-archive) own supplementary long-form design material that is not a phase contract.
- `docs/archive/*` owns historical and superseded design material.

## Milestone approval authorities

The defect-recall remediation ships in three milestones. Each has a designated
exit authority, and none is self-approvable by the implementer — implementers
may prepare evidence but may not self-approve holdout adjudication, v3
enforcement, XF publication, or shared boundary-registry changes.

| Milestone | Scope | Exit authority | Independent exit gate |
| --- | --- | --- | --- |
| A — Planner quality | Risk vectors, traceability, evidence states, value equivalence (Tasks 1–5, 4B) | Planner maintainer; blind score by an independent QA architect who is NOT the implementation owner | Training regressions (BCIN-8337/8171), BCIN-2681 proportionality control, sealed BCED-4819 holdout, no unresolved P0/P1 equivalence or route |
| B — Execution contract | `qa_execution_contract.json` producer + v3 consumer (Tasks 6–7) | Browser-test maintainer | v3 tests, four-feature offline shadow gate, amplification/fixture gates, explicit `shadow → enforce` approval |
| C — Learning loop | Feedback ingestion, boundary proposals, XF Stage-B review (Task 8) | Knowledge curator + planner maintainer | Confirmed fact reuse, failed-attempt non-promotion, reviewed boundary proposal, XF reviewer reasons |

Failure in Milestone B or C never rolls back Milestone A. One person may hold
multiple roles, but the BCED-4819 holdout adjudicator cannot be the
implementation owner. The current scorecard and required-approvals register
live in the benchmark: see the defect-recall MILESTONES document under
`benchmarks/defect-recall/`.

## Authority precedence

When two active documents disagree, resolve in this order:

1. the latest accepted ADR amendment;
2. executable contract tests plus the current implementation;
3. `SKILL.md`;
4. active `references/*.md`;
5. `CONTEXT.md`;
6. historical plans and superseded ADR text (never authoritative).

If the implementation and the latest accepted ADR genuinely disagree, stop and
record a separate behavioral decision. Do not silently edit prose to match code.
