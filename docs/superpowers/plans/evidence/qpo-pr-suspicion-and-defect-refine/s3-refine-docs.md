# Stage 3 eyeball — Live Refine Jira then GitHub recapture

Captured 2026-08-29 this turn from `wayfinder/qpo-pr-suspicion-and-defect-refine-s3` (`run.sh --help` exit 0). Operator confirmed at `/stage-done`.

## How to get there

```bash
bash skills/qa-plan-orchestrator/scripts/run.sh --help
```

Also: `skills/qa-plan-orchestrator/SKILL.md` Arguments `--refine` bullet and the Evidence states sentence under Risk, Evidence, and Value Contracts.

## What good looks like

Live `simplified` `--refine` re-dispatches **Jira then GitHub every invocation**, including `available` / `legitimately_empty`. Fail-closed restore of previous `context/` artifacts; no new `qa_plan_final.md` on a failed look. Frozen-bound recaptures neither. Mixing live GitHub or a new extra key into a frozen-bound refine is refused.

## `--help` (this turn, exit 0)

Refine usage includes the recapture / fail-closed / frozen-bound contract:

```
  --refine <ISSUE_KEY>   Diff the hand-edited qa_plan_final.md against new evidence and merge (idempotent).
                         Live simplified re-dispatches Jira then GitHub every invocation (including
                         available / legitimately_empty). A failed look restores previous context/
                         artifacts and halts with no new qa_plan_final.md. Frozen-bound recaptures
                         neither; mixing live GitHub or a new extra key is refused.
```

Extra-key frozen refuse is still present on the phase-pipeline flag (kept from Stage 2):

```
  --extra-key <JIRA-KEY> Operator-only. Repeatable and comma-separated. Unions well-formed Jira keys
                         onto task.operator_extra_keys (add-only) so they join the live Phase 1
                         inventory with provenance operator_extra. Membership bypasses --as-of,
                         --exclude-defects, tree membership, and Jira 404. A frozen-bound generate
                         or --refine with a new extra key is refused. No agent may pass this flag.
                         --request-file does not feed this list.
```

## SKILL.md (this turn)

Arguments `--refine`:

> Live `simplified` re-dispatches **Jira then GitHub every invocation**, including when status is already `available` or `legitimately_empty`; GitHub still runs when Jira bytes are unchanged. A failed look restores previous `context/` artifacts and halts with no dispositions and no new `qa_plan_final.md`. Frozen-bound `--refine` recaptures neither Jira nor GitHub. Mixing live GitHub or a new extra key into a frozen-bound refine is refused.

Evidence states:

> Live `simplified` `--refine` always re-dispatches Jira then GitHub (including `available` / `legitimately_empty`); other families and leftover `comprehensive` keep nonterminal retry (`unavailable` / `pre_implementation`). A failed look is never `legitimately_empty`.
