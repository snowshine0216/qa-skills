# Plan: BCIN-8194 Phase 3a — reconcile Stage 5's object queue against the frozen v3 manifest

Supersedes Phase 3a in `plans/2026-07-26-bcin-8194-improvement-fixes.md` (F1: "has no join key and was NOT
implemented"). That finding is correct for BCIN-8194 as observed, but the investigation behind this plan
shows the underlying cause is **staleness, not a missing join key** — see Context.

---

## Context (required)

### What Phase 1 (this session) found

The original plan's F1 concluded objects_to_create and `coverage_execution_manifest.json` share no join
key: manifest fixture vocabulary is 5 logical capability classes, objects_to_create holds 21 concrete
names, and neither concrete names nor scenario ids occur in the manifest. That is true of BCIN-8194's
on-disk artifacts. It is **not** true structurally:

1. **Legacy (v1/v2) already has a working join key.** [manifestBuilder.mjs:20-42](skills/qa-browser-test/scripts/lib/coverage-contract/manifestBuilder.mjs:20)
   resolves each check's `fixture_name` from `objects_to_create.iteration_fixture_bindings` keyed on
   exactly `(source_scenario_id, dimension, value, surface)`. This works because both artifacts parse the
   *same* `qa_plan_input.md`'s `Iterates:` lines — one mechanically via `parseQaPlan`
   ([parseQaPlan.mjs:247](skills/qa-browser-test/scripts/lib/test-plan/parseQaPlan.mjs:247)), one by the
   qa-dep-classifier agent, explicitly instructed to copy them verbatim (`BINDING_RULE`,
   [depClassifierBuilder.mjs:20](skills/qa-browser-test/scripts/lib/object-provisioning/depClassifierBuilder.mjs:20)).

2. **v3's manifest never reads objects_to_create, and its staleness check never re-derives from it either.**
   [runStage.mjs:813-827](skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs:813): the v3 branch builds
   `freshV3` solely from `consumption.contract` (qa-plan-orchestrator's `qa_execution_contract.json` sidecar);
   `assertV3ManifestIntegrity`/`assertManifestNotStale` never touch objects_to_create. Contrast v2: its
   staleness check re-derives the manifest from *current* `objectsToCreate` on every resume
   ([runStage.mjs:871-876](skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs:871)) — v2 structurally
   cannot silently drift stale against it. v3 has no equivalent guard.

3. **On BCIN-8194's real artifacts**, verified directly (not inferred):
   - The frozen manifest's `plan_sha256` byte-matches the current `context/qa_plan_input.md` exactly
     (`consumeExecutionContract`'s digest check passed) — the manifest is provably current.
   - All 40 campaign `scenario_titles` match 1:1 and uniquely against a fresh `parseQaPlan` of that same
     current plan (checked via script, zero duplicates, zero misses).
   - The manifest's 12-dimension `checks[].values[].dimension` vocabulary is an **exact set match**
     against the current plan's 12 `Iterates:` dimensions.
   - The *stale* `objects_to_create.iteration_fixture_bindings` reference a materially different, older
     plan revision (e.g. today's `scenario-02` is about `subscribe-to-email-privilege`; the stale binding
     for `scenario-02` names `email-delivery-on-trigger`/`MBX_TwoRecipients` — a different scenario
     entirely). Stage 2 (dependency_classification) was never re-run after the plan's last refine.

4. **Synthetic fresh-run probe** (isolated fixture, no BCIN-8194 data touched): a small synthetic plan,
   parsed with `parseQaPlan`, matching "fresh" bindings, and a matching v3-shaped manifest, run through a
   prototype reconcile (campaign `scenario_titles` → scenario id via the `parseQaPlan` crosswalk → per-campaign
   reachable `(scenario_id, dimension, value)` tuples). Result: fresh bindings resolved `in_scope: true`;
   one deliberately-injected stale binding resolved `in_scope: false`. The mechanism works end-to-end when
   both sides are fresh.

**Conclusion:** the disjoint vocabulary is not structural to coverage-contract v3. It is caused by a missing
freshness invariant — nothing stamps objects_to_create with the plan revision it was derived from, and
nothing checks that stamp against the frozen manifest's `plan_sha256` before Stage 5 dispatches. This fix is
entirely containable within `skills/qa-browser-test` — no `skills/qa-plan-orchestrator` change, and no
manifest schema version bump (the v3 manifest already carries `plan_sha256`;
[objectsLayout.mjs:11-12](skills/qa-browser-test/scripts/lib/object-provisioning/objectsLayout.mjs:11) already
carries arbitrary top-level keys on objects_to_create through unmodified, the same mechanism
`acceptance_fixture_bindings` already rides).

---

## Decisions likely to change (required)

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Where to stamp plan provenance | `source_plan_sha256` computed from `context/qa_plan_input.md` bytes at **promotion** time (`classifierPromotion.mjs`, reusing `verifyPlanDigest`'s hash pattern) | Stamp at prompt-build time in `depClassifierBuilder.mjs` and thread it through the staging file (more semantically precise — captures the plan bytes the agent actually read — but requires plumbing through the spawn manifest/staging contract) | **Low.** Single call site; promotion happens moments after dispatch in the normal flow so the two are equivalent in practice. |
| Staleness disposition | **Fail closed**: throw typed `OBJECTS_TO_CREATE_STALE` when `objectsToCreate.source_plan_sha256 !== manifest.plan_sha256` (or either is absent) on a v3 run, blocking Stage 5 entirely | Reconcile anyway with best-effort matching (silently degrades to F1's failure mode — marks everything unreachable, dispatches nothing) | **Medium.** Once operators depend on the hard stop + recovery verb, loosening it needs a new escape hatch (mirrors `EXECUTION_CONTRACT_DIGEST_MISMATCH`'s existing fail-closed precedent). |
| Fix scope | **v3-only** (branch on `coverage_contract_version === 3`); v1/v2 untouched | Also harden v1/v2 | **Low.** v2's `assertManifestNotStale` already re-derives from current `objectsToCreate` every resume (Context #2) — verified structurally immune to this failure mode already. |
| Join mechanism | Reconcile using objects_to_create's own `iteration_fixture_bindings[].source_scenario_id` cross-referenced against the manifest via a **fresh `parseQaPlan` title→id crosswalk** (campaign `scenario_titles[]` → scenario id → that scenario's current `(dimension, value)` pairs) | Ask qa-plan-orchestrator to add scenario ids to the execution contract schema so the crosswalk isn't needed | **Low now.** Would be superseded, not broken, if that schema addition lands later — this reconcile only needs to change its lookup source, not its shape. |
| Where `out_of_scope` status lives | **Persisted**: write back to objects_to_create via the existing `updateObjectStatus` repository call, so it's visible on future reads/resumes without recomputation | Ephemeral: compute in-memory inside Stage 5 only, recomputed every run | **Low-medium.** A new status value must be taught to `STATUSES`/`HANDOFF_TERMINAL` (objectsManifest.mjs) and the final-report prompt — same cost either way, but ephemeral would also need Stage 5 to always re-run the parse+reconcile on every resume instead of once. |
| Staleness recovery | Add `reset-dependency-classification <runDir>` CLI verb (mirrors the `waive-gate`/`reingest-unit` precedent in `v3AdminCli.mjs`) that resets Stage 2 to `pending` via the existing `resetStage` helper | Leave recovery as an undocumented manual `task.json` edit | **Low.** Small, additive verb; matches the established "always ship an escape-hatch verb for a new fail-closed gate" convention from Phases 1b/1c/2a. |

---

## Assumptions & open questions (required)

**Assumptions**
1. `context/qa_plan_input.md` is present and unchanged between Stage 2's dispatch and its promotion within
   one continuous attempt (already an implicit assumption of the existing pipeline; promotion happens
   immediately after the classifier agent completes, per `runStage.mjs:560-571`).
2. `parseQaPlan`'s scenario title uniqueness (verified 0 duplicates on BCIN-8194's real 40-scenario plan) is
   the general case, not a coincidence of that one plan. A title collision would make the crosswalk
   ambiguous for that scenario only; the reconcile should treat an ambiguous title as "cannot resolve" and
   leave the affected object's scope untouched (safe default), never as "cannot resolve" being fatal for
   the whole run.
3. An object with zero `iteration_fixture_bindings` referencing it (e.g., acceptance-only, or genuinely
   unbound) is left untouched — never marked `out_of_scope` — per the plan's original "never drop what
   might be needed" bias. Only an object whose *every* referencing binding resolves unreachable is marked.
4. TDD throughout, tests mirror source paths under `skills/qa-browser-test/scripts/test/**`, never colocated.

**Open questions**
- **Q1.** Should `reset-dependency-classification` also delete the stale `objects_to_create/` store outright,
  or just reset the stage status and let the next Stage 2 run overwrite it? *Recommendation: reset status
  only — `promoteClassifierOutput`'s `installObjectsManifest(..., { expectedFormat: 'missing' })` call
  already throws `OBJECTS_ALREADY_EXISTS` on a conflicting pre-existing aggregate, so leaving the old store
  in place would immediately surface as a clear, actionable error rather than silent overwrite — the verb
  should make that explicit in its own output/dry-run.* Confirm before implementing the verb.
- **Q2.** Does a manifest ever legitimately lack `plan_sha256` on a v3 run (e.g., an older frozen manifest
  from before `buildV3Manifest` started stamping it)? If so, the staleness gate must fail closed on that
  absence too (never treat missing-on-both-sides as "vacuously fresh"). Confirm no existing v3 fixture
  relies on an absent `plan_sha256` passing today.

---

## Steps

### 1. Stamp objects_to_create with plan provenance
- Test first: `promoteClassifierOutput` on a fixture staging file stamps `source_plan_sha256` matching
  `sha256(context/qa_plan_input.md)`; the post-install verification comparison still passes (stamp is part
  of both the installed and "expected" normalized aggregate); a re-promotion of identical staged content is
  still idempotent.
- In [classifierPromotion.mjs](skills/qa-browser-test/scripts/lib/object-provisioning/classifierPromotion.mjs:104),
  before `installObjectsManifest`, build `{ ...aggregate, source_plan_sha256: <hash> }` (spread, never mutate
  `aggregate` in place) using the same `createHash('sha256')` pattern `verifyPlanDigest` already uses. Rides
  through `objectsLayout.mjs` untouched as opaque top-level metadata — no layout/schema change.

### 2. Pure staleness gate + reconcile (new module)
- Test first (`skills/qa-browser-test/scripts/test/coverage-contract/v3ObjectReconcile.test.mjs`):
  - v3 manifest + mismatched/absent `source_plan_sha256` → `assertObjectsFreshForV3` throws typed
    `OBJECTS_TO_CREATE_STALE`.
  - v3 manifest + matching stamp + a binding whose `(scenario_id, dimension, value)` resolves via the title
    crosswalk to a live manifest check → object stays untouched (in scope).
  - Same, but the binding's tuple is absent from every campaign the object's scenario resolves to → object
    marked `out_of_scope`.
  - Object with zero referencing bindings → left untouched (assumption 3).
  - Ambiguous/duplicate scenario title → that scenario's tuples are skipped (treated unresolved), never fatal.
  - v1/v2 manifest (or `coverage_contract_version` absent) → both functions are inert no-ops (scope: v3-only).
  - Idempotent: reconciling an already-`out_of_scope` aggregate a second time is a no-op.
- New file `skills/qa-browser-test/scripts/lib/coverage-contract/v3ObjectReconcile.mjs` (kept separate from
  `manifestReconcile.mjs`, whose own header scopes it explicitly to v2 task.json projection identity):
  `OBJECTS_TO_CREATE_STALE`, `assertObjectsFreshForV3({ objectsToCreate, manifest })`,
  `buildScenarioTitleIndex(parsedPlan)`, `reconcileObjectsToCreate({ objectsToCreate, manifest, parsedPlan })`.
  Pure — no I/O.

### 3. Wire into Stage 5
- Test first: a fresh v3 fixture run with one manifest-unreachable object → excluded from `requests[]` /
  `spawn_manifest_objects.json`, persisted as `out_of_scope`, not counted as `partial`/`failed` in the
  audit path. A stale fixture run (mismatched stamp) → `runObjectCreation` throws `OBJECTS_TO_CREATE_STALE`
  before any dispatch.
- In [runStage.mjs](skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs:1764)'s `runObjectCreation`,
  before the `isPending` filter (~:1891): read the frozen `coverage_execution_manifest.json`; if
  `coverage_contract_version === 3`, call `assertObjectsFreshForV3` (let it throw), then parse
  `context/qa_plan_input.md` via `parseQaPlan`, call `reconcileObjectsToCreate`, and persist any newly
  `out_of_scope` entries via the existing `updateObjectStatus` repository call before computing
  `standaloneFiles`/`strategyObjects`. Add `'out_of_scope'` to the stage-local `TERMINAL_STATUSES` set
  (:1877) so it is excluded from `isPending` like `created`/`partial`/`failed`, but keep it out of any
  "real failure" accounting.

### 4. Teach status consumers about `out_of_scope`
- [objectsManifest.mjs](skills/qa-browser-test/scripts/lib/object-provisioning/objectsManifest.mjs:11): add
  `'out_of_scope'` to `STATUSES`; add to `HANDOFF_TERMINAL` (handled, never flagged incomplete at handoff).
- `finalReportBuilder.mjs`'s report-writing prompt: instruct the agent that `out_of_scope` objects are
  descoped-as-stale, never counted among partial/failed Stage 5 outcomes.
- Grep for any other exhaustive status switch/enum at implementation time (checklist item, not enumerated
  here) and confirm each either already passes `out_of_scope` through harmlessly or is updated.

### 5. Operator recovery verb
- Test first: `reset-dependency-classification <runDir>` resets `task.stages.dependency_classification` to
  `pending` (via the existing `resetStage` helper) and leaves every other stage untouched; running it twice
  is idempotent.
- Add to [v3AdminCli.mjs](skills/qa-browser-test/scripts/lib/coverage-contract/v3AdminCli.mjs) alongside
  `runWaiveGateCli`/`runReingestUnitCli`; wire into `runStage.mjs`'s CLI dispatch
  ([runStage.mjs:3439](skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs:3439)) next to the existing
  `waive-gate`/`reingest-unit` branch.

---

## Verification (required)

| # | Claim | Exact check |
|---|---|---|
| 1 | Provenance stamp is written and idempotent | `npx vitest run skills/qa-browser-test/scripts/test/object-provisioning/classifierPromotion.test.mjs` |
| 2 | Staleness gate + reconcile are correct, pure, v3-only | `npx vitest run skills/qa-browser-test/scripts/test/coverage-contract/v3ObjectReconcile.test.mjs` |
| 3 | Stage 5 fails closed on stale objects_to_create; dispatches correctly on fresh | New/extended `runStage` object_creation test: stale fixture throws `OBJECTS_TO_CREATE_STALE`; fresh fixture with one unreachable object excludes it from `spawn_manifest_objects.json` and marks it `out_of_scope`, not a failure |
| 4 | Recovery verb works | New `v3AdminCli` test: `reset-dependency-classification` resets exactly the one stage, idempotent on a second call |
| 5 | No regressions | `npx vitest run skills/qa-browser-test lib` green; check `ps aux \| grep vitest` before trusting any timeout (shared-machine landmine, per HANDOFF). `npx vitest run skills/qa-plan-orchestrator` unchanged (this plan touches zero files there) |
| 6 | BCIN-8194 untouched | No command in this plan reads or writes `output/qa-browser-test/BCIN-8194/**`; `bcin8194Compat.e2e.test.mjs` result unchanged before/after |

---

## Out of scope (required)

- **No `skills/qa-plan-orchestrator` changes.** Investigation (Context) found the join key already exists
  end-to-end within `skills/qa-browser-test` once freshness is verified; no upstream schema change is needed.
- **No manifest schema version bump.** `plan_sha256` already exists on the frozen v3 manifest; the new
  `source_plan_sha256` field on objects_to_create rides through as existing opaque top-level metadata.
- **Legacy v1/v2 path.** Verified structurally immune (its own staleness check already re-derives from
  current `objectsToCreate` every resume) — untouched by this plan.
- **Retroactively fixing BCIN-8194.** Its run is closed (hard constraint, every prior session): never
  `--resume`, never edit `task.json`, never re-create its Stage 5 objects. This plan only prevents the
  failure mode on future v3 runs.
- **Auto-triggering Stage 2 re-run on staleness detection.** Fails closed and requires the operator to
  explicitly invoke `reset-dependency-classification` — no silent state mutation to route around a
  fail-closed gate, matching existing convention.
- **`acceptance_fixture_bindings` handling.** Those cover zero-Iterates scenarios; Stage 3a (per the
  original plan's A6) is specifically about Iterates-covering fixtures.
