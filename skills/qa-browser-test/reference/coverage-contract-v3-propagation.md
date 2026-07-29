# coverage-contract v3 — cause, propagation, and closure

`failure_kind` in a unit's `result.json` reads like a cause. It is not. It is a **propagation
directive**: `FAILURE_KINDS` in `scripts/lib/coverage-contract/failureConsequences.mjs` is
consumed by `propagationEventsForFailure`, so the value chosen decides **what else gets
blocked**.

Three fields, three questions, and they are no longer entangled:

| field | question |
|---|---|
| `status` | can a retry of THIS unit ever succeed here? |
| `failure_kind` | what else must stop? |
| `evidence.observed` | what actually happened, in English |

## The propagation table

| kind | blast radius |
|---|---|
| `auth` / `environment` / `build_health` | `pauseRun: true` — halts the whole run |
| `fixture` | every non-terminal unit sharing the failed unit's **fixture NAME** on the same **surface** |
| `reset` | campaigns sharing contaminated state |
| `product_assertion` | that campaign's dependents plus its non-diagnostic canaries; declared diagnostics activate instead |
| `unavailable` | **nothing** |

`unavailable` means *this one unit / persona / build is not available here*. BCIN-8194 needed
it three times — a missing `USR_NoEmailPriv` persona, a missing second server build, no mobile
client on the host — and had none, so the operator hand-wrote a `RECLASSIFICATION_NOTE.md`:
`environment` would have halted a run that was not broken, and `fixture` blames whatever
dashboard the unit happens to name and takes that dashboard's healthy siblings down with it.

Pick by the blast radius you intend, then say the actual cause in `evidence.observed`. A kind
that reads right in English and propagates wrong is the worse error.

## Propagation is policy; closure is structure

They are separate mechanisms, and the separation is the point.

**Propagation** (`campaignScheduler.propagationEventsForFailure`) applies the table above —
what a kind *declares*.

**Closure** (`unitReachability.unreachableUnitEvents`) runs for **every** kind: a unit whose
campaign-dependency chain can no longer reach `pass` has a *determined* outcome, not a pending
one. It is closed `blocked` / `dependency-unreachable`.

Closure is what makes a zero-blast-radius kind safe. `depsSatisfied` requires a dependency's
master to be `pass`, so without closure an `unavailable` master would strand its dependents
`pending` forever — never runnable, and `pending` blocks completion. Before this, `fixture` and
`reset` had exactly that hole (only `product_assertion` closed dependents), which is the
deadlock that surfaced as *"has non-terminal units but none are runnable"*.

## Terminal statuses a result.json may claim

`resolveScenarioStatus` accepts `pass | fail | blocked | unsupported`.

`unsupported` (#469) is the terminal, non-propagating status for "no retry of this unit can
ever succeed here". It was already in the journal vocabulary (`V3_UNIT_STATUSES`), already
excluded from `V3_COMPLETION_BLOCKERS`, and simply unreachable — no `result.json` could name
it. Pair it with `failure_kind: 'unavailable'`.

`deferred` is **operator-only** and deliberately absent from the result enum. It is an approved
trim recorded through a `run.sh` verb; admitting it would let a subagent trim its own assigned
work, which is what the pass-bias guard exists to prevent.

An off-enum or missing status still resolves to `blocked`, never to `pass`.

## Ingestion order is reported, not silent

`propagationEventsForFailure` filters the kind's candidates (`fixtureFailureCandidates` and
friends) on `notTerminal`, so a fan-out only reaches units still open when the failing result
is ingested. That has not changed — but it is no longer invisible.

`propagationEventsForFailure` returns `orderSensitive`: the units this failure **would** have
blocked had it arrived earlier. Non-empty means the run's outcome depended on dispatch order.
It is warned on the console and recorded in the journal:

```json
"order_sensitivity": [
  { "failed_unit_id": "...", "failure_kind": "fixture",
    "spared_unit_ids": ["..."], "ts": "..." }
]
```

In BCIN-8194 five healthy Library units, including a 24-check P1, survived only because the
blocked `result.json` files were deferred and restored last. The only record of it was a note
the operator wrote by hand.

```bash
# Which units would a blocked/fixture result take down with it?
node -e 'const m=require("<runDir>/coverage_execution_manifest.json");
const f=m.execution_units.find(u=>u.unit_id===process.argv[1]);
console.log(m.execution_units.filter(u=>u.unit_id!==f.unit_id&&u.fixture===f.fixture&&u.surface===f.surface).map(u=>u.unit_id));' "<unitId>"
```

## Nothing runnable is two different situations

`classifyIdleDispatch` (`v3IdleDispatch.mjs`) separates them:

- **`awaiting-inflight`** — units are running in their subagents. `runV3Execution` returns
  with the stage left open; the orchestrator re-enters. Not an error.
- **`deadlock`** — work is outstanding and nothing is in flight. Throws, **naming the stuck
  units**.

Both used to throw the same `Error`, and both appeared in `trace.jsonl` as a stage `fail`.
BCIN-8194 carries a real `lifecycle: "fail"` at 01:21:38Z for two P0/P1 units that were simply
mid-flight; the orchestrator resolved it by re-entering 89 seconds later. Telling the two apart
required cross-referencing scenario timestamps by hand.

**P2/P3 withholding.** `selectRunnableUnits` withholds P2/P3 only while a P0/P1 is *running* or
*pending and dispatchable* — which is what this module's header always claimed ("every
**runnable** P0/P1 unit"). A P0/P1 parked on a dependency that can no longer be satisfied is
stuck, not queued, and no longer withholds anything. Note this recovers the parked case only:
the pilot's measured ~2h13m of withheld P2 work was mostly a genuine P0/P1 mid-flight on a
single serial lane, which is the priority policy working as designed.

Escape hatch when one specific unit must run regardless: build its manifest directly with
`buildScenarioPrompt` + `buildScenarioManifest` — the same builders `v3DispatchEntries` uses,
so the prompt is byte-identical — bypassing `selectRunnableUnits`.

## Related

- [cli-flags.md](cli-flags.md) — **Operator Recovery Verbs**: `reingest-unit` lands a corrected
  `result.json` (including a corrected `failure_kind`) without hand-editing the journal;
  `record-manual-gate` closes a `manual_required` unit; `waive-gate` excuses a run-accounting
  gate that is irreducibly unsatisfiable.

**Evidence:** BCIN-8194 run `20260728T100433Z-e4466533` (`finalized`, completeness `pass`,
531 trace records), Stage-6 completion 2026-07-29. Shipped as
[#469](https://github.com/xuyin_mstr/qa-skills/issues/469) /
[#471](https://github.com/xuyin_mstr/qa-skills/issues/471) /
[#472](https://github.com/xuyin_mstr/qa-skills/issues/472).
