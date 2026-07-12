# MASTER-PLAN — Golden-oracle recall credit + refine UX-evidence gate

Mode: backlog
Project type: non-web
PR shape: A
Item order: 001, 002, 003    # LOCKED by dependency scan (2026-07-12): all 3 items code-independent (zero cross-imports); ordered by size/risk = source-spec §9 default
Sonnet override: none        # N=3 (< 5), full Opus authoring; user may request `Sonnet override: spec, plan`

## Branch strategy

- Feature branch (synthesized, off `main`): `autodev/oracle-recall-refine-gate-feature`
- Sub-branches: `claude/oracle-recall-refine-gate-001` / `-002` / `-003`
- Sub-PRs target the feature branch (Mode A). The feature branch is **never** auto-merged into
  `main` — Phase 3 opens a roll-up PR into `main` and leaves it for the operator (no
  protected-merge opt-in was given this turn).

## Per-mode skill contract (backlog)

Every IN item runs the full pipeline — no shortcuts:

| Phase | Skill / dispatch | Model | Verdict file |
|-------|------------------|-------|--------------|
| spec | `superpowers:brainstorming` | opus | `items/<id>-spec.md` |
| grill | `grill-with-docs` (auto-accept) | opus | `items/<id>-grill.md` (`^Verdict: PASS`) |
| plan | `superpowers:writing-plans` | opus | `items/<id>-plan.md` |
| branch | `git switch -c` | — | — |
| impl | `superpowers:subagent-driven-development` | sonnet | commit SHA |
| drift | in-prompt (no skill) | sonnet | `items/<id>-drift.md` |
| ship | `/ship` (PR + docs + inline review) | sonnet | `items/<id>-ship.md` + `items/<id>-review.md` |
| verify | `/verify` (non-web branch of the XOR) | sonnet | `items/<id>-verify.md` |
| pr-review | `/code-review` on the open PR | sonnet | `items/<id>-pr-review.md` |
| fix | triage if any of 3 post-ship verdicts FAIL | sonnet | re-run failing verifier only |
| merge | `gh pr merge --squash --delete-branch` | — | merge SHA |

**Post-ship XOR:** non-web → `/verify` only. No `<id>-qa.md` file is ever created.

## Authoring context note (why grill is not redundant here)

The source spec is already brainstormed + operator-grilled (§10). The per-item brainstorming and
grill subagents therefore treat the relevant source-spec section **and §10's settled decisions as
authoritative, non-reopenable intent** — brainstorming produces a focused item-spec, grill aligns
against the domain model and **authors the ADRs/CONTEXT entries §9.4 requires** (grill earns its
keep here by producing docs, not by re-litigating). Any grill finding that contradicts a §10
decision is surfaced, not silently applied.

## Run-level gates (end of Phase 2, once)

- `run-doc-sync` (Sonnet) — CONTEXT.md / `docs/adr/**` / references match every merged functional change.
- `run-final-verify` (Sonnet `/verify`) — smoke the integrated feature branch; escape-hatch PASS
  allowed for "library with no integrated entry" (per-item verifies sufficient).

## Exit contract

Per item: drift + ship PASS, and all 3 post-ship verdicts (verify + review + pr-review) PASS /
PASS-WITH-NITS, plus grill PASS. Run: every IN row has its 6 verdict + 2 presence files;
`run-doc-sync` PASS; `run-final-verify` PASS. No close-out / `.autodev-current` deletion until all hold.
