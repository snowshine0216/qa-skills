# coverage-contract v3 — `failure_kind` is a propagation directive

`failure_kind` in a unit's `result.json` reads like a cause. It is not. `FAILURE_KINDS` in
`scripts/lib/coverage-contract/campaignScheduler.mjs` is consumed by
`propagationEventsForFailure`, so the value chosen decides **what else gets blocked**.

| kind | effect on the rest of the run |
|---|---|
| `auth` / `environment` / `build_health` | `pauseRun: true` — halts the whole run |
| `fixture` | blocks every non-terminal unit sharing the failed unit's **fixture NAME** on the same **surface** |
| `reset` | blocks campaigns sharing contaminated state |
| `product_assertion` | blocks that campaign's dependents plus its non-diagnostic canaries only |

Pick by the blast radius you intend, then say the actual cause in `evidence.observed`. A kind
that reads right in English and propagates wrong is the worse error.

## The gap: no honest code for "this one thing is unavailable"

Three real BCIN-8194 blockers had no fitting value:

- a missing **user persona** (`USR_NoEmailPriv`, present in the object inventory but never
  wired into the run's credential pool),
- a missing **second server build** (a version-matrix oracle cell),
- **no mobile client** on the host.

`environment` reads correctly and halts the run over an environment that is not broken.
`fixture` is the right *category* — the missing thing genuinely is an unprovisioned asset —
but propagation keys on the manifest's fixture NAME, so it blames whatever dashboard the unit
happens to name and blocks that dashboard's healthy siblings.

The journal vocabulary already contains `unsupported` and `deferred`, which are terminal and
do **not** propagate — but no `result.json` can produce them: `resolveScenarioStatus`
(`scripts/lib/scenario-execution/scenarioStatus.mjs`) emits only `pass|fail|blocked`. Tracked
as [#469](https://github.com/xuyin_mstr/qa-skills/issues/469).

That run's `campaign_ed186046:master` was reclassified `environment` → `fixture` by hand, with
a `RECLASSIFICATION_NOTE.md` and a `failure_kind_reclassified` block in its `result.json` — the
supported way to record such a decision until the taxonomy grows a non-propagating code.

## Two operational consequences, both load-bearing

**1. Ingestion ORDER decides whether healthy units survive.** `fixtureFailureEvents` filters on
`notTerminal`, so ingesting a blocked result while its siblings are still pending blocks them;
ingesting it after they are terminal is a no-op. Nothing warns the operator. In that run five
healthy Library units — including a 24-check P1 — survived only because the blocked
`result.json` files were deferred and restored last. Tracked as
[#471](https://github.com/xuyin_mstr/qa-skills/issues/471).

```bash
# Which units would a blocked/fixture result take down with it?
node -e 'const m=require("<runDir>/coverage_execution_manifest.json");
const f=m.execution_units.find(u=>u.unit_id===process.argv[1]);
console.log(m.execution_units.filter(u=>u.unit_id!==f.unit_id&&u.fixture===f.fixture&&u.surface===f.surface).map(u=>u.unit_id));' "<unitId>"
```

**2. `selectRunnableUnits` withholds every P2/P3 unit while ANY P0/P1 is `pending`.** A
blocked-but-not-yet-ingested P0/P1 therefore deadlocks all P2 work, which collides head-on with
(1) — measured at ~2h13m of withheld P2 work in that run. Tracked as
[#472](https://github.com/xuyin_mstr/qa-skills/issues/472).

Escape hatch when one specific unit must run regardless: build its manifest directly with
`buildScenarioPrompt` + `buildScenarioManifest` — the same builders `v3DispatchEntries` uses,
so the prompt is byte-identical — bypassing `selectRunnableUnits`.

## Related

- [cli-flags.md](cli-flags.md) — **Operator Recovery Verbs**: `reingest-unit` lands a corrected
  `result.json` (including a corrected `failure_kind`) without hand-editing the journal;
  `record-manual-gate` closes a `manual_required` unit; `waive-gate` excuses a run-accounting
  gate that is irreducibly unsatisfiable.

**Evidence:** BCIN-8194 run `20260728T100433Z-e4466533` (`finalized`, completeness `pass`,
531 trace records), Stage-6 completion 2026-07-29.
