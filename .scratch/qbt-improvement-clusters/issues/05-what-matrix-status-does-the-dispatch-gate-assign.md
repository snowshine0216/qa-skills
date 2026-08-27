# What matrix status does the dispatch gate assign?

Type: grilling
Status: resolved
Blocked by:

## Question

Non-product units must not spawn `qa-scenario-executor`. The three kinds are: exclusion / “do not invent” / scope-lock units; fixtures already known missing (`object_id: null`, operator forbade create); missing Environment Pool `{role.slot}`.

What matrix status and `failure_kind` does each kind get? When does scope freeze fail closed because the operator request required those slots, versus marking the unit `out_of_scope` and continuing the rest of the run? Keep `out_of_scope` distinct from `blocked`. Do not provision pool slots. Do not make this ticket a QPO planner change.

## Answer

Dispatch gate, orchestrator-authored, no `qa-scenario-executor` for any of the three kinds. Never `pass`. Never `blocked` (that bucket is “in scope, retry might help”; missing `result.json` must not collapse back into it). v3 `failure_kind` is a propagation directive, not a cause.

| Kind | `status` | `status_reason.code` | v3 `failure_kind` | `testable` |
|---|---|---|---|---|
| Exclusion / do-not-invent / scope-lock | `out_of_scope` | `CHARTER_EXCLUDED` | `null` | `false` |
| Operator-forbade-create (`object_id: null`, do-not-create) | `out_of_scope` | `FIXTURE_CREATE_FORBIDDEN` | `null` | `false` |
| Missing Environment Pool `{role.slot}` | `unsupported` | `MISSING_ENV_SLOT` | `unavailable` | `false` |
| Frozen `--scenario` exclusion (unchanged) | `out_of_scope` | `EXECUTION_SCOPE_EXCLUDED` | `null` | `false` |

Missing-slot `unsupported` is the existing result status “retry will never help here.” It is **not** an [[Unsupported execution unit]] (those stay non-browser Surface-coordinate rows). `out_of_scope` stays the operator-scope bucket; charter and create-forbidden share that status with distinct reason codes, never `EXECUTION_SCOPE_EXCLUDED`.

Stage 5: do-not-create objects do not spawn `qa-object-creator`. Persist not-created / `out_of_scope`. Never stamp `status: created` with `object_id: null`. Dependents then take `FIXTURE_CREATE_FORBIDDEN`. Stage 5 tried-and-failed objects stay `blocked` / `DEPENDENCY_UNMET` and are not this ticket.

Recognition is structured only: frozen `--scenario` excluded ids; planner `testable: false` / charter ⛔; execution-contract / `Uses:` missing slot; `object_id: null` plus do-not-create. No title/notes regex. Unmarked exclusion units may still spawn until the sibling QPO map graduates.

Fail closed (do not start Stage 6 fan-out) only when the captured operator request or CLI flags match a closed token list against a slot that is absent from the live pool: `bi_web`, `webstation`, `nowrite`, `USR-NO-VLDB`, downlevel build ids, and `{role.slot}` spellings. “Do browser test against tec-l-1183620” does not match. Plan `Uses:` lines mark `MISSING_ENV_SLOT`; they do not abort.

Orchestrator writes canonical `scenarios/<id>/result.json` and `meta.json` at the gate (no usage-estimator prompt). Stage 8 already knows the shape. Gated units do not change overall run status, do not enter `run_usage.missing_keys`, and do not force `partial` by themselves. Summary lines `Out of scope:` and `Unsupported:` already exist. Honesty for a named-but-absent slot is the Stage 6 preflight abort, not a pass/partial after the Library units.

This ticket does not implement the gate.

## Comments

- 2026-08-24: claimed. Grilling opened on the dispatch-gate status model. Facts already locked from destination: skip spawn for all three kinds; do not provision pool slots; QPO authoring stays fog; keep `out_of_scope` distinct from `blocked`.
- 2026-08-24: Round 1. Exclusion → `out_of_scope` with a distinct reason (not pass, not blocked). Operator-forbade-create → `out_of_scope` (Stage-5-failed stays blocked, out of this ticket). Missing slot → result `unsupported`, not `out_of_scope` and not an Unsupported execution unit. Fail closed only when the operator request names the missing role/slot. Structured markers only; no title heuristics.
- 2026-08-24: Round 2 agreed. Codes `CHARTER_EXCLUDED` / `FIXTURE_CREATE_FORBIDDEN` / `MISSING_ENV_SLOT`. No overall partial / no `missing_keys`. Closed-list token match on request+CLI. Orchestrator writes `result.json` + `meta.json`. v3 `failure_kind: unavailable` on missing-slot only. Stage 5 skips the creator and never stamps `created` with a null id. Operator confirmed the lock. Resolved.
