# Handoff — BCIN-8194 follow-ups (items 1–5)

**Date:** 2026-07-29
**Previous handoff:** [`docs/handoffs/2026-07-29-bcin-8194-traced-pilot.md`](2026-07-29-bcin-8194-traced-pilot.md) (COMPLETE)
**Branch:** `claude/bcin-8194-followups` · **Worktree:** `.claude/worktrees/bcin-8194-followups`
**Base:** `main` @ `41de5b8b`

The pilot run `20260728T100433Z-e4466533` was NOT touched: it stays `finalized`, completeness
`pass`, 531 trace records. Everything here is upstream of it.

## Three premises that turned out to be wrong

Worth recording, because two of them would have sent the next session down a dead end.

### PR #461 did not cause the run.sh test failures

All three failing `prepBatch.test.mjs` assertions (`requires a runDir`, `No run found`,
`takes no options`) exit inside `run.sh` **before** `node` is invoked, so `cliArgs.mjs` is never
reached. The bash `describe` block predates #461 (added in `98c8383c`, the original prep-batch
feature). Measured cause:

```
nvm source only              10.492s
run.sh prep-batch (usage err) 10.378s
lib/common.sh only             0.830s
```

`run.sh` sourced nvm above every verb's validation. The tests use
`spawnSync(…, { timeout: 15000 })`; a timed-out `spawnSync` returns `status: null` (so
`expect(r.status).not.toBe(0)` still passes) and `stderr: ''` — which is exactly the "empty
stderr where an error message is expected" symptom, and exactly why the count moves with load.
`run-sh-help-no-nvm.bats`'s own header had already diagnosed this failure mode for `--help`
under #374; it just assumed nvm cost 0.38s.

### Fixing the route does not make the waivers unnecessary — it moves the failure earlier

`mobile` is in `GATED_ROUTES`, so a correctly-routed mobile campaign is `manual_required`,
which `V3_COMPLETION_BLOCKERS` treats as a hard completion blocker — and nothing could close
one. `directVerbs.mjs` had `waive-gate`, `reingest-unit` and
`reset-dependency-classification`, no more. Hence the new `record-manual-gate` verb below.

Upstream, `manualGateFailures` also refuses promotion for a P0/P1 gated campaign with no named
gate owner, so a BCIN-8194-shaped plan now needs
`context/execution_gate_assignments_<KEY>.json` before Phase 7 will emit. That is the intended
loud failure, not an obstacle.

### `QA_APP_URL` was already documented

It landed in `SKILL.md:294` after the previous handoff was written. Only `.env.example` was
missing it.

## What shipped

Three commits on `claude/bcin-8194-followups`.

### 1. Route derives from the master surface (`bb839f0c`)

`resolveRoute` ended in a hardcoded `return 'browser'`. The route cannot come from the fixture
row — `DSH_SnapshotCapable` backs that run's Library, Android AND iOS campaigns at once. It now
comes from the campaign's **master** coordinate (the one v3 dispatches first and unlocks
canaries behind), resolved in `buildCampaign` after `selectMasterCoordinate`. An explicit
declaration still wins; an unregistered platform throws.

The platform→route table is registry DATA at
`skills/qa-plan-orchestrator/references/platform-execution-routes.json`, loaded by
`lib/execution/platformRoutes.mjs`. Two reasons, both load-bearing: a new delivery client
should get a route by editing `references/` (the accretion path a new surface token already
takes), and `scripts/lib/` is under the `noFeatureCoupling` guard, which forbids exactly the
product vocabulary those platform names are made of (`\bios\b` is in its token list).

**The audit the brief asked for — the silent default hid more than the pilot saw:**

| artifact | mis-routed | classes |
|---|---|---|
| BCIN-8194 plan run `bd9fc994` | 8 | mobile → browser |
| BCIN-8194 plan run `020d0d9b` | **17** | 11 mobile, **3 Workstation**, **2 reverse-manual** |
| BCIN-8337 trial-1 (a different feature) | 2 | Android + Developer |

Two classes the pilot never saw. `Workstation-SubscriptionMonitor` → browser is the desktop
client mislabelled browser-drivable. And two `Library-SubscriptionList` campaigns declared
`route: manual` — the **reverse** error, which is not the silent default at all and is only
caught by the schema cross-check (`routeSurfaceFailure`); it would have frozen two
browser-reachable campaigns `manual_required` for nothing.

Also in this commit: `record-manual-gate`, the `result.json` shape guard (#473), the dropped
`Skill()` preflight (#475), the run.sh operator verbs (#476), and `.env.example`.

### 2. Inbox consolidation (`3b630beb`)

`subscriptions.md` (532 lines, 36 pending entries) became `subscriptions/`, an index over
eleven sub-topics, applying the Topic Growth Rule **first** so promotion could not rebuild the
monolith `TODOS.md` records from BCIN-8337. Sections were partitioned verbatim; every inbound
link repointed. The 12 non-subscription entries went to their declared destinations, two of
which are new files.

### 3. Ratchet-driven split (`2176405a`)

The cross-check took `executionContractSchema.mjs` from exactly 200 lines to 223 — a NEW
oversized module. The two route-shaped rules moved to `executionRouteGateRules.mjs`
(schema 223 → 185). `GATED_ROUTES` moved with them and is imported from its physical home;
re-exporting through the schema is its own ratchet violation (facade-routed import).

## Issues filed

[#468](https://github.com/xuyin_mstr/qa-skills/issues/468)–[#477](https://github.com/xuyin_mstr/qa-skills/issues/477)
are `improvement_suggestions.md` items 1–10, one each, with the original file:line evidence.
[#478](https://github.com/xuyin_mstr/qa-skills/issues/478) is an inbox entry re-routed here
rather than consolidated (it is about qa-plan-orchestrator's drafting prompts, not about
driving a browser).

Fixed on this branch: **#468, #473, #475, #476**. Still open: **#469** (`failure_kind` has no
non-propagating code — `resolveScenarioStatus` emits only `pass|fail|blocked`), **#470**
(a dormant conditional canary reported as a crash), **#471** (fixture fan-out is
ingestion-order dependent), **#472** (a normal poll tick logged as a stage failure), **#474**
(two subagent calls missing from `cost_report`), **#477** (lane preflight misses per-user
fixture visibility), **#478**.

`reference/coverage-contract-v3-propagation.md` DOCUMENTS #469/#471/#472; it does not fix them.

## Verification

```
npm run ratchet:qpo    OK — no ratchet regressions, all violations assigned
npm run ratchet:qbt    OK — no ratchet regressions, all violations assigned
npx bats tests/bash/run-sh-verb-usage-no-nvm.bats tests/bash/run-sh-help-no-nvm.bats   5/5 ok
```

`run.sh` usage errors: **10.38s → 0.75s**. The node path: **7.12s → 1.44s** (nvm is now the
fallback, taken only when PATH carries no node satisfying `.nvmrc`).

Full suite: **7 files / 13 tests failed, 14355 passed**. Every one of the seven was re-run
against a clean `main` checkout and fails there too — all pre-existing, none a regression:

| file | why |
|---|---|
| `skillGovernance/vitestConfigParity` | the worktree has no local `node_modules`; passes in the main checkout |
| `skillGovernance/featureKeyedBacklink` | missing `[[capability-matrix-advanced-sort]]` backlink |
| `runPhase2_5` | sibling digest gate |
| `qaSkillDocumentationDiagrams` | doc-diagram assertion |
| `qa-plan-gap-miner` run.{help,boundaryProposals,missingFindings} | 3 files |

**qa-browser-test is now fully green** — the starting baseline on `main` in this worktree was
**5 files / 15 tests failed**, all of them the `spawnSync` timeout above. `generateFixture`,
`runShPhaseLogs`, `runStageEnsureLanesAuthed` and `defects-analysis/orchestrate.integration`
also stopped failing: they were load-flakes off the same ~10s-per-`run.sh`-spawn tax.

## Next

1. **Merge this branch**, then decide #469 — the `failure_kind` taxonomy is the root of #471
   and #472 as well, and all three bit the pilot in the same afternoon.
2. **Regenerate BCIN-8194's plan** if a future run needs the mobile units routed honestly. It
   will now refuse to emit until `context/execution_gate_assignments_BCIN-8194.json` names a
   mobile gate owner — which is the point.
3. The archive is at
   `skills/strategy-test/drafts/inbox-archive-2026-07-28-pre-BCIN-8194-pilot.md.consolidated`
   (gitignored, main checkout only). Delete it once this branch merges.

```bash
cd /Users/xuyin/Documents/Repository/qa-skills && gh pr view --json url,title,state 2>/dev/null || git log --oneline -3
```
