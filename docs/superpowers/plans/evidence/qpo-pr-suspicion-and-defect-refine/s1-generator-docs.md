# Stage 1 eyeball — generator stamp / recovery prose

Captured 2026-08-28 this turn from `wayfinder/qpo-pr-suspicion-and-defect-refine-s1` (`8cddc64cc`).
Operator confirmed 2026-08-28 (`confirme` + `/stage-done`).

## How to get there

```bash
bash skills/qa-plan-orchestrator/scripts/run.sh --help
```

Also: `skills/qa-plan-orchestrator/README.md` (Run section) and
`skills/qa-plan-orchestrator/SKILL.md` Arguments `--generator` bullet + optional
`FQPO_GENERATOR` env table. The fourteen-row phase table is unchanged.

## What good looks like

Tokens still `simplified` | `comprehensive`. New live comprehensive needs CLI
`--generator comprehensive` plus a non-empty `PLAN_QUALITY_ORCHESTRATOR_RECEIPT`.
Env-only `FQPO_GENERATOR=comprehensive` is refused. Unstamped prefix `--resume`
and unstamped finalized `--refine` infer `simplified`. Later-phase unstamped
`--resume` = start a new run. No “pass `--generator comprehensive` once”
recovery line.

## `--help` (this turn, exit 0)

```
  --generator <simplified|comprehensive>
                         Plan generator for this run. simplified (default) is Dynamic-template-v5;
                         comprehensive is the Current QPO pipeline. A fresh run stamps CLI if present,
                         else FQPO_GENERATOR, else simplified — except first-entry comprehensive,
                         which needs CLI --generator comprehensive and a non-empty
                         PLAN_QUALITY_ORCHESTRATOR_RECEIPT. Env-only FQPO_GENERATOR=comprehensive
                         is refused. --resume / --refine continue a present stamp; omit is fine;
                         a disagreeing CLI or env is refused. Unstamped --resume in the shared
                         prefix (phase_0 … phase_2_5) infers simplified. Unstamped --resume after
                         2.5 refuses; start a new run. Unstamped finalized --refine infers simplified.
```

Refine bullet:

```
  --generator <simplified|comprehensive>
                         Same stamp contract as the phase pipeline (see above). --refine continues
                         the run's generator stamp and does not change a present one. An unstamped
                         finalized plan infers simplified.
```

Forbidden recovery string: `grep -F 'pass --generator comprehensive once'` on
`--help` and `SKILL.md` this turn: no matches.

## README (Run section)

```
`--generator simplified|comprehensive` (env: `FQPO_GENERATOR`) selects the plan
generator. Unset means `simplified` (Dynamic-template-v5). `comprehensive` is
the Current QPO pipeline. A fresh run stamps CLI if present, else env, else
`simplified`, except first-entry `comprehensive` which needs CLI
`--generator comprehensive` and a non-empty `PLAN_QUALITY_ORCHESTRATOR_RECEIPT`.
Env-only `FQPO_GENERATOR=comprehensive` is refused. `--resume` and `--refine`
keep a present stamp; omit is fine; a disagreeing flag is refused. Unstamped
`--resume` in the shared prefix infers `simplified`; later-phase unstamped
`--resume` needs a new run. Unstamped finalized `--refine` infers `simplified`.
```

## SKILL.md

Arguments `--generator` bullet matches the help contract (first-entry
comprehensive = CLI + receipt; env-only refuse; unstamped prefix resume /
finalized refine infer `simplified`; later-phase unstamped resume = new run).

Optional env table: first-entry `FQPO_GENERATOR=comprehensive` is refused; new
Current QPO is CLI + `PLAN_QUALITY_ORCHESTRATOR_RECEIPT`, not a live new-run env
choice. Stamped `comprehensive` omit-keep does not need the receipt.

## Pin (A3, not this eyeball)

`buildQpoCommand` still passes `'--generator', 'comprehensive'` and
`env: { PLAN_QUALITY_ORCHESTRATOR_RECEIPT: receiptPath }`
(`qpoInvocation.mjs:36-38`).
