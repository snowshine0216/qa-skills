# Handoff — BCIN-8194 traced pilot (run-trace PILOT step) — **COMPLETE**

**Date:** 2026-07-29
**Previous handoff:** [`docs/handoffs/2026-07-28-run-trace-qa-browser-test-b1-b4-x1.md`](2026-07-28-run-trace-qa-browser-test-b1-b4-x1.md)
**Run:** `output/qa-browser-test/BCIN-8194/runs/20260728T100433Z-e4466533/` — **`finalized`**
**Env:** `tec-l-1183620` · **Plan:** `output/qa-plan-orchestrator/BCIN-8194/runs/20260724T084616Z-bd9fc994/qa_plan_final.md`

## Goal — met

Execute the PILOT: a real instrumented qa-browser-test run producing a live `trace.jsonl`, a
non-empty unit grain, and a run that reaches `finalized`. **All four goals are now met.** The
earlier revision of this document recorded the first three as done and finalization as the one
outstanding item; that item is closed.

```
run_report.json   status: finalized      finalized_at: 2026-07-29T02:36:14.778Z
                  completeness: pass     0 violations
trace.jsonl       531 records, 0 unparsable, no write failures
                  305 stage / 107 io / 94 step / 25 llm   across 12 stages
units with grain  21        llm_calls  23
```

Trace grew from the 181 records / 8 stages the pilot had at handoff time to 531 / 12, now
including `knowledge_save`, `final_report`, `run_boundary` and `repro_report`.

## Final run accounting (unit-level — v3 is not check-level)

23 execution units · 20 campaigns · 68 declared checks · digest
`ebd02c7facd163f5979019b9e3ceaf9c259f72b8dd8ad3ed5ce5f9d7770ced32`

| | count | note |
|---|---|---|
| pass | 9 | includes the budget-parity canary at the consumption coordinate |
| fail | 0 | |
| blocked | 13 | 9 = never-dispatched mobile; 3 = persona/version fixture gaps; 1 = confirmed PRODUCT_GAP |
| conditional | 1 | mandatory canary, correctly dormant — its Android master was blocked |

Twelve browser units were executed in this session on top of the one that had already passed.

## The two decisions this session had to make

### 1. The 9 mobile units — `blocked/fixture` + two attributed waivers

Both routes were simulated against the real frozen manifest before choosing:

| route | complete | p0p1 block | total block | gates |
|---|---|---|---|---|
| `blocked` + `fixture` | yes | 33.3% | 39.1% | fails 2 → waived, attributed, reported |
| `blocked` + `product_assertion` | yes | 0% | 0% | passes silently, but asserts product failures that never happened |

`environment` is unusable — it sets `pauseRun` and halts the run.

Chosen: `fixture` + two waivers approved by **Yin, Xue**, recorded in
`coverage_v3_gate_waiver.json` and re-stated in `coverage_v3_metrics.json` and the final report.

> **The previous handoff's waiver command was wrong on two counts.** `p0p1FixtureBlockMax` is not
> a valid gate id (`addWaiver` rejects it); the ids are `p0p1_fixture_block` and
> `total_fixture_block`. And **two** waivers are needed, not one — the total rate is 39.1% against
> a 5% ceiling. Also, SKILL.md documents `run.sh waive-gate`, but run.sh does not implement it:

```bash
node skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs waive-gate <runDir> \
  --gate p0p1_fixture_block --reason "..." --approved-by "..."
```

Only **three** seed results were hand-written (one per surface+fixture pair); the scheduler's own
surface-scoped propagation derived the other six.

### 2. Fixture ownership — serial as `mstr1`, not five lanes

Reconciled: only the four `SUB_*` fixtures are per-user (they live in mstr1's My Subscriptions).
`DSH_SnapshotCapable`, `RPT_Subscribable` and `DOC_Subscribable` are in
`MicroStrategy Tutorial > Shared Reports > BCIN-8194` and are visible to every account. So the
conflict touched exactly two pending units plus a canary — not the whole run.

`QA_BROWSER_LANES=1` costs almost nothing here: `batchStateCompatible` yields **12 batches for 14
runnable units** (11 singletons), so five lanes would have run 1-wide nearly the whole way anyway.

## Landmines — both fixed, in [PR #459](https://github.com/xuyin_mstr/qa-skills/pull/459)

Branch `claude/qbt-stage6-tmpdir-and-session-guard`. 4436 tests pass, `ratchet:qbt` clean.

1. **`TMPDIR` override blew the unix socket cap.** The dispatched unit env pointed `TMPDIR` at the
   per-attempt scratch dir; playwright-cli derives its socket from `$TMPDIR`, giving a **209-byte**
   path against the 104-byte `sun_path` cap (96 under the host TMPDIR). Every unit's session open
   failed silently regardless of session name, invalidating `sessionName.mjs`'s
   `MAX_SESSION_NAME_LENGTH` budget from the outside. `TMPDIR` is no longer overridden;
   `QA_BROWSER_SCRATCH_DIR` still carries scratch isolation.
2. **`grep -qw "$QA_BROWSER_PW_SESSION"`** matched `qa-BCIN-8194` inside the lane row
   `- qa-BCIN-8194-w1:` (`-` is not a word character). Now matched as a whole `- <name>:` row. The
   new test executes the emitted snippet in a real bash shell against captured
   `playwright-cli list` output — a string assertion passes against the broken version.

## Gotchas discovered THIS session (all new)

- **`failure_kind` is a propagation directive, not a cause.** Three real blockers — a missing user
  persona, a missing second server build, and no mobile client — have no honest code. `environment`
  halts the run; `fixture` blames the dashboard the unit happens to name and blocks its healthy
  siblings. `unsupported`/`deferred` are terminal and non-propagating but **unreachable**:
  `resolveScenarioStatus` emits only `pass|fail|blocked`. Captured in `drafts/inbox.md`.
- **Ingestion ORDER is load-bearing and unguarded.** `fixtureFailureEvents` filters on
  `notTerminal`, so *when* a blocked result is ingested decides whether siblings live. Five healthy
  Library units (including the 24-check P1 `campaign_9d8b153a:master`) survived only because their
  blocked siblings' `result.json` files were deferred and restored last.
- **`selectRunnableUnits` withholds every P2/P3 unit while ANY P0/P1 is `pending`** — so a
  blocked-but-unrecorded P0/P1 deadlocks all P2 work, colliding with the point above. Escape hatch:
  build one unit's manifest directly with `buildScenarioPrompt` + `buildScenarioManifest` (the same
  builders `v3DispatchEntries` uses, so the prompt is byte-identical).
- **`campaign_ed186046:master` was reclassified** `environment` → `fixture` by the operator; status
  `blocked` and both check verdicts unchanged. See its `RECLASSIFICATION_NOTE.md` and the
  `failure_kind_reclassified` block in its `result.json`.
- **Report builders do not validate `result.json`.** A hand-written seed whose `observations` was a
  string rather than an array crashed Stage 8 with `(r.observations || []).map is not a function`.
- **Subagents get no env.** Under `SUBAGENT_RUNTIME=claude` they inherit neither the orchestrator's
  shell nor the manifest's `openclaw.env`, so every dispatch must inject `QA_BROWSER_PW_SESSION`,
  the screenshot/scratch/usage paths and the library credentials by hand. They also lack the
  `Skill` tool, so the `Skill({skill:"strategy-test"})` preflight in every manifest always fails —
  tell them to read `skills/strategy-test/SKILL.md` directly instead.
- **v3 is unit-level.** Checks feed only the amplification denominator; a unit reporting zero
  `mark-check` calls is not a gap. `--status`'s `master_checks: 0` line is the v2 renderer showing
  v2 fields on a v3 run.
- **Stale session-registry zombies persist.** The pre-fix run-id-named sessions
  (`qa-20260728T100433Z-e4466533*`) still list as `- browser "<name>"` and cannot be closed — `list`
  reports them while every command says "not open". Inert, and they cannot match the fixed guard.

## QA findings (product, not harness)

- **`SUB_EmailBursting` is a confirmed `PRODUCT_GAP`** after four independent attempts. Bursting
  stays hard-disabled even on purpose-built content with `Customer Email` on PageBy; Edit
  Subscription drops the control entirely; and the Library dashboard editor exposes **no
  page-by/group-by surface at all**, so the product's own stated precondition is unauthorable from
  Library. Supporting objects: `DSH_BurstingCapable` (`3DDFF73070480F215D1B1B9DCC733DAA`),
  `RPT_BurstingCapable` (`7DA4FBFF684D09B43E39A6916040F054`).
- **Document content locks delivery type to Snapshot in create as well as edit** — a hard lock;
  Playwright itself refuses the click. Dashboards narrow the Type list 4→2 between create and edit
  but stay enabled. Reports default to Email/Excel.
- **Email Subject is read-only/admin-locked project-wide** on this environment — governance, not a
  Snapshot regression.
- **Toggling Email Notification off suppresses the email while the snapshot is still generated** —
  confirmed against scoped Mailpit windows AND the app's own `POST/PUT /api/subscriptions` payloads
  (`sendContentAs: "library_snapshot"`, `notSendEmail` tracking the toggle).
- A **Run Now within ~10s of the subscription's own schedule tick** delivered one notification
  despite a just-saved OFF state; a re-test clear of the boundary suppressed correctly. Timing/
  staleness observation, not a confirmed defect.
- The backend retains a **stale `notSendEmail: true`** after switching back to Email, with no
  observed delivery effect. Data hygiene.
- **`USR_NoEmailPriv` exists in the object inventory but its credentials were never wired into the
  run's environment pool** — the fixture-provisioning gap behind the persona blocks.
- The environment suffered at least one **Intelligence Server outage** mid-run (503 burst →
  "Intelligence Server is not connected" → login page), recovered by backoff.

## Still open

1. **The upstream mis-routing** — qa-plan-orchestrator emitted all 23 units `route: browser`.
   `EXECUTION_ROUTES` already contains `mobile`, and `GATED_ROUTES` makes it freeze units
   `manual_required`. `resolveRoute()` in `executionCampaignGrouping.mjs` silently defaults to
   `'browser'` when no fixture row carries an `execution_route`. This one defect is what forced both
   waivers. **Fix here and the waivers become unnecessary.**
2. **Merge [PR #459](https://github.com/xuyin_mstr/qa-skills/pull/459)** — the two session fixes are
   on a branch; `main` still ships both landmines.
3. **`skills/strategy-test/drafts/inbox.md` was never consolidated** — archived intact to
   `drafts/inbox-archive-2026-07-28-pre-BCIN-8194-pilot.md` (1655 lines, gitignored) to clear Stage
   1's `LEFTOVER_INBOX` guard. It holds prior BCIN-8194 Mailpit knowledge (the Webmail device id
   routing to Mailpit; "Run Now" has no toast, so a scoped Mailpit delta is the only oracle). Run
   the skill's Consolidate step on it.
4. **`improvement_suggestions.md`** ranks 10 verified harness defects with file:line evidence —
   several are worth filing as issues.
5. `QA_APP_URL` is required by `ensure-lanes-authed` but appears in neither SKILL.md's env table nor
   `.env.example`.

## Artifacts

| file | bytes |
|---|---|
| `final_report.md` | 28.6k |
| `reverification_report.md` | 40.6k |
| `improvement_suggestions.md` | 21.6k |
| `run_report.json` | status `finalized`, completeness `pass` |
| `coverage_v3_gate_waiver.json` | 2 attributed waivers |
| `trace.jsonl` | 531 records |

## Re-verify the outcome

```bash
cd /Users/xuyin/Documents/Repository/qa-skills && node -e 'const r=require("./output/qa-browser-test/BCIN-8194/runs/20260728T100433Z-e4466533/run_report.json");console.log(r.run.status, JSON.stringify(r.completeness))'
```
