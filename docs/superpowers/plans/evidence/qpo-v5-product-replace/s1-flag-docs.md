# Stage 1 eyeball — operator flag prose

Captured 2026-08-18 from `wayfinder/qpo-v5-product-replace-s1` (`fc21ef08`).

## How to get there

```bash
bash skills/qa-plan-orchestrator/scripts/run.sh --help
```

Also: `skills/qa-plan-orchestrator/README.md` (Run section) and
`skills/qa-plan-orchestrator/SKILL.md` Arguments bullet + optional env table.

## What good looks like

Tokens `simplified` / `comprehensive` only. Unset = `simplified`. No Replay
campaign scores, BCVE-6124, unsupported rate, or scored no-go.

## `--help` (pipeline + refine)

```
--generator <simplified|comprehensive>
                         Plan generator for this run. simplified (default) is Dynamic-template-v5;
                         comprehensive is the Current QPO pipeline. A fresh run uses CLI if present,
                         else FQPO_GENERATOR, else simplified, and stamps generator on task.json and
                         run.json. --resume / --refine continue that stamp; omit is fine; a
                         disagreeing CLI or env is refused. An unstamped in-flight or finalized run
                         is refused until --generator comprehensive once.
```

Refine usage repeats the same tokens and says `--refine` continues the stamp
and does not change a present one.

Forbidden strings in `run.sh --help`, `README.md`, and the new SKILL flag
prose: none of `BCVE-6124`, `unsupported rate`, `0.6029`, `no-go`,
`Similarity-bar`, `Replay campaign`.

## README

`--generator simplified|comprehensive` (env: `FQPO_GENERATOR`) selects the plan
generator. Unset means `simplified` (Dynamic-template-v5). `comprehensive` is
the Current QPO pipeline. Stamp + resume/refine rules match `--help`.

## SKILL.md

Arguments bullet starts with `` `--generator <simplified|comprehensive>` ``.
Optional env table has `FQPO_GENERATOR`. The fourteen-row phase table is
unchanged in this stage (sequence substitution is Stage 2).
