# How does the operator loop dispatch a live v5 run?

Type: grilling
Status: resolved
Blocked by: 01, 07

## Question

Current QPO is one `run.sh` / `--resume` loop over `SPAWN_MANIFEST:` phases. Dynamic-template-v5 is `prepare` / `next` / `complete` / `verify` with a four-call ceiling.

What loop does the operator (and the skill contract) run when the default generator is Dynamic-template-v5? Same `run.sh <KEY>` with an internal router? A documented next/complete loop inside the skill? Something else?

The flag that selects the Current QPO pipeline must keep today's `run.sh` loop byte-stable enough that a flagged run is still the Current QPO pipeline, not a v5-shaped subset.

Do not add a hosted-API stand-in for dispatch. Do not require the operator to call the benchmark `run.mjs` by hand.

## Answer

One operator loop for both tokens: `run.sh <KEY>` and `--resume` after each `SPAWN_MANIFEST:`. After Phase 2.5, `simplified` emits v5 analyze / draft / conditional review / refactor as ordinary spawn manifests (one action per resume), then XF 4.5, checkpoint 5b, Phase 7. SKILL.md does not document `next` / `complete` / `verify`. Operators never call `run.mjs`.

Live `simplified` does not run recorded `verify` or `compare`. Production finalize is Phase 7.

`comprehensive` keeps today’s fourteen-stage `run.sh` loop. No hosted-API stand-in. This ticket does not implement. SKILL.md / `--help` rewrite ships with implementation (flag tokens + this loop).

## Comments

- 2026-08-18: claimed. Grilling opened on the operator dispatch loop. Facts: `simplified` sequence is `0 → 0.5 → 1 → 2 → 2.5 →` v5 generate `→ 4.5 → 5b → 7`. Ticket 07: `run.sh` wraps recorded v5; operators do not call `run.mjs`. Ticket 01: `--resume` continues the `generator` stamp. Recorded v5 is `prepare` / `next` / `complete` / `verify` (optional `compare`). Current QPO is `run.sh` / `--resume` over `SPAWN_MANIFEST:`. `comprehensive` must keep today's fourteen-stage `run.sh` loop. No hosted-API stand-in for dispatch.
- 2026-08-18: Round 1 agreed. Q1 = same `run.sh` / `--resume` / `SPAWN_MANIFEST:` (v5 actions as ordinary manifests). Q2 = no live `verify` / `compare`. Resolved.
