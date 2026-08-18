# What is the feature-flag contract?

Type: grilling
Status: resolved
Blocked by:

## Question

Production generator substitution makes Dynamic-template-v5 the default plan generator and keeps the Current QPO pipeline selectable. What is the operator-facing flag contract?

Resolve: the flag's name; env vs CLI vs both; default polarity (unset = Dynamic-template-v5); fail-closed handling of unknown values; whether the choice is per-run only or can persist per feature; what `task.json` / `run.json` must stamp so a `--resume` cannot finish on the other generator.

Do not invent a second product name. Do not let the Current QPO path stay the unset default. Do not silently treat an unrecognized value as either generator.

## Answer

Operator-facing closed enum. Tokens: `simplified` = Dynamic-template-v5, `comprehensive` = Current QPO pipeline. Surfaces: `FQPO_GENERATOR` and `--generator`. No `--comprehensive` alias. No `references/` shard.

Fresh run: CLI if present, else env, else `simplified`. CLI may override env without error. Unset env (key absent) is the default. Trim + lowercase; only the two tokens are accepted. Empty string, whitespace, and any other value are a usage error (exit 1). `FQPO_GENERATOR=` is not `simplified`.

First entry stamps `generator: "simplified" | "comprehensive"` on both `task.json` and `run.json`. `--resume` continues that stamp. Omitting the flag on resume is fine. A disagreeing CLI or env is refused. An unstamped in-flight run is refused until the operator passes `--generator comprehensive` once; then stamp and continue. Never infer `simplified` for a missing stamp.

Document the same contract in `skills/qa-plan-orchestrator/README.md`, `SKILL.md`, and `run.sh --help` (cliOptionParity). This ticket does not implement the flag or edit those files.

No new product name. Glossary terms stay Dynamic-template-v5 and Current QPO pipeline. `--refine` and the dispatch loop stay on later tickets.

## Comments

- 2026-08-18: claimed. Grilling opened on the operator-facing flag contract. Facts already locked: unset default is Dynamic-template-v5 (destination); Current QPO pipeline is the selectable path; unrecognized must not silently resolve. Precedent: `FQPO_ENABLE_CAPABILITY_FETCH` fail-closes on unknown values; `--as-of` stamps `task.backtest` once so a `--resume` that lost the flag cannot finish as a normal run; `--no-xf-audit` is a one-shot CLI override of `FQPO_XF_AUDIT_ENABLED`; design-map / `--feature-type` persist per feature (ask-once). This ticket is the flag contract only — replacement-boundary, `--refine`, and the dispatch loop stay on later tickets.
- 2026-08-18: Round 1. Q1 = both env and CLI. Q2 = closed enum, operator tokens `simplified` (Dynamic-template-v5) and `comprehensive` (Current QPO pipeline); unset = simplified. Q3 stated as option 3 (machine/env default, no per-feature shard) plus “user can swap to comprehensive by adding the argument.” That last clause contradicts option 3’s “no per-run CLI.” Synthesis to confirm: no `references/` shard; env is machine default; CLI is a per-invocation override. Operator also required README documentation of the change.
- 2026-08-18: Round 2 agreed. Q3 synthesis locked (no shard; env machine default; CLI per-invocation). Q4 = `--generator <simplified|comprehensive>` matching `FQPO_GENERATOR` (no `--comprehensive` alias). Q5 = fresh run: CLI > env > `simplified`; CLI/env disagree is not an error. Q6 = `--resume` continues the stamp; omitted flag is fine; disagreeing CLI/env is refused. Q7 = document in skill README + `SKILL.md` + `run.sh --help`.
- 2026-08-18: Round 3 agreed. Q8 = stamp `generator` as the operator token on `task.json` and `run.json`. Q9 = trim/lowercase; unset = default; empty/unknown = usage error. Q10 = unstamped `--resume` refused until `--generator comprehensive` once. Operator confirmed the lock. Resolved.
