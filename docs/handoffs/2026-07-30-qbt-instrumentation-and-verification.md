# Handoff — qa-browser-test instrumentation, verification detail, and the phase ledger

Successor to `docs/handoffs/2026-07-30-dashboard-ledger-and-relative-rundir.md`. That
handoff left four items; this one left five. **All of them are now closed**, including the
`generateRunReport` item that had been carried open across two handoffs. This records the
reasoning that is not obvious from the diffs, and what is genuinely left.

## Goal

Close the previous handoff's remaining items (2–4) plus two the operator raised (a
misrendered phase ledger, and a report that stated conclusions without stating how anything
was verified) — then, in a second pass, close this handoff's own five.

## Branch + PR

Plan of record for the first pass:
`docs/plans/2026-07-30-qbt-instrumentation-and-ledger-ux.md`.

**First pass** — all merged to `main` on 2026-07-30:

- **PR #513** `claude/qbt-ledger-ux-legend` — dashboard layout + qbt stage legend. Merge `302726d9`.
- **PR #517** `claude/qbt-trace-instrumentation` — user prompt, agent calls, observed io. Merge `439d08f8`.
- **PR #519** `claude/qbt-report-verification-detail` — `## Verification Detail` + executor contract. Merge `d200edc8`.

**Second pass** — one PR per Remaining item, ordered by risk:

- **PR #522** `claude/durable-slot-skip-reason` — a skipped durable record says so.
- **PR #525** `claude/screenshot-observed-io-decision` — the measured screenshot arithmetic (comment-only).
- **PR #526** `claude/verification-never-ran` — a scenario that never ran stops reading as an executor gap.
- **PR #527** `claude/post-completion-spawn-signal` — the two post-completion stages throw the spawn signal.

All four merge cleanly **together** — verified in a scratch worktree before merging, because
GitHub's `MERGEABLE` is pairwise against `main` only. Combined tree green.

## Environment & ports

- Dashboard: `node tools/run-dashboard/server.mjs --port 4317`, viewer at http://localhost:4317.
  Read-only with one write surface (`POST /api/annotate`); never writes into a run directory.
  **Restart it from a checkout that has the merge** — a long-lived instance serves the code it
  started with, which is how one session nearly concluded a fix "didn't take".
- Deep link straight to a run: `http://localhost:4317/#<skill>/<feature>/<run-id>`.
- **A fresh worktree has no `node_modules`** and must be linked before anything works:
  ```bash
  ln -s /Users/xuyin/Documents/Repository/qa-skills/node_modules node_modules
  ```
  Without it `npx` still finds vitest by walking up, so suites appear to run — but per-package
  checks fail on missing paths and unrelated skill tests time out. Those failures are not real.
- **`QA_LIBRARY_DEFAULT_PASS` is not set anywhere on this machine** — not in `.env`, not in
  `~/.qa-skills/.env`, not in a login shell. A fresh authenticated qa-browser-test run is
  therefore impossible from here without the operator supplying it. The environment itself is
  live: `tec-l-1183620.labs.microstrategy.com` answers 200, mailpit on `10.23.33.67:8025`
  answers 200, and an unauthenticated session lands on `/auth/ui/loginPage`.

## Done (with evidence)

### First pass

- [x] **Phase ledger renders correctly.** Three compounding defects, all measured on the live
      viewer before and after: `.ph-hd` declared **5** grid tracks while `phaseRow` appended
      **6** children (the ✎ button wrapped to a phantom row); the name/stage tracks were fixed
      at 52px/92px, which a 24-character `dependency_classification` overflowed *over* its
      neighbour; and `viewModel`'s `label: stage.stage` fallback printed every row's identity
      twice. Evidence — computed style read off the running page:
      before `5 tracks / 6 cells / 16px 52px 92px …` and row text `▶initinitclosed`;
      after `6 tracks / 6 cells`, `--ph-stg: 27ch`, row text `▶S1initclosed`.
- [x] **qa-browser-test has a stage legend.** 13 labels (`S1`–`S10`, `PC1`–`PC3`) generated into
      `skills/qa-browser-test/reference/stage-legend.md`, drift-guarded **both ways** against
      `TRACE_PIPELINE`. Regenerate with
      `node skills/qa-browser-test/scripts/lib/docs/applyStageLegend.mjs`.
- [x] **The user prompt can no longer be silently absent.** A capture that did not happen is
      recorded under its own key, `operator_request_capture: {captured, reason, checked_at,
      source}`, and the dashboard prefers that reason over its generic sentence.
- [x] **Every non-unit agent call is recorded, with a readable prompt.**
- [x] **Observed-output io rows raise ledger coverage without adding gate promises.**
      `declared: false`, which `traceEvidence` never promotes to a promise.
- [x] **The report says HOW each scenario was verified.** `## Verification Detail`, built in
      code and handed to the summarizer as ground truth.
- [x] **`verification[].method` is now part of the executor contract** — `dom_probe`,
      `network_payload`, `screenshot`, `mailpit`, `cli`, `operator_manual`.

### Second pass

- [x] **A report that cannot claim a durable slot now says so** (PR #522). It was silent in
      the strongest sense: `generateRunReport` returned `durablePath: null` and **no caller
      read the field** — both `runReportCli`s took `.report` and discarded the rest — so a
      skipped durable record was recorded nowhere at all. `describeRunLayout` in
      `stampProvenance.mjs` now answers `{managed, reason}` with `describeManagedRun` a thin
      adapter over it, so the two views cannot disagree; a drift guard asserts every fixture
      through both. Three reasons are kept apart because they need different responses (a
      relative path is a caller mistake; a non-`runs/` parent is a pre-migration directory; no
      `output/` above it is an override working as intended). Both CLIs print
      `DURABLE_RECORD_SKIPPED: …` to **stderr** and leave stdout and the exit code alone.
- [x] **Executors DO populate `verification[]` — confirmed empirically.** A real
      `qa-scenario-executor`, given a prompt generated by the **current** `buildScenarioPrompt`,
      wrote a result carrying **4 entries across 3 distinct methods** (`cli`, `dom_probe` ×2,
      `screenshot`), each with `expected`, `observed` and evidence, and the eyeball check
      honestly labelled `screenshot` rather than dressed up as a probe. Against **0 of 16** on
      the pre-contract run. **Scope, stated plainly: one scenario, not a full run** — see the
      credential note above; the scenario was scoped to the login page, which needs none.
- [x] **The `check_results` backfill question is settled: it already backfills.** `checksOf`
      falls back to the scenario's own array and then to the manifest-derived flattened list,
      and on the real run that already yields **every structured row that exists** — 3 rows
      from 2 scenarios, with the flattened list matching no additional scenario. Nothing
      further can be backfilled without inventing evidence.
- [x] **A scenario that never ran no longer reads as an executor gap** (PR #526). The
      investigation above turned this up: of the 21 scenarios reported as "recorded no
      verification", **seven never ran at all** — `synthesizeMissingResults` invents them so
      the Total counts every planned scenario, and it already knew why each had nothing.
      Measured on the real run, 21 splits into **14 that ran and recorded nothing** (the true
      gap) and **7 that never ran**, each naming its own reason; section length and evidence-row
      count unchanged. Entries are marked `result_absent: true` explicitly rather than inferred
      from `status_reason`, which belongs to the workflow state and no real result.json carries.
- [x] **Screenshots stay OUT of observed-io, and the arithmetic is now recorded where the
      decision lives** (PR #525) — `observedIo.mjs`, not a handoff that gets deleted. See the
      corrected numbers below.
- [x] **The two post-completion stages throw the spawn signal** (PR #527), so the choke point
      owns their dispatch record and the hand-rolled copy is gone. See the deviations below for
      what the `saveState` check actually found and why the sweep exclusion survived.

## Remaining

Nothing from this handoff's list is open. Two things were **found** during the second pass and
deliberately not done; both are scoped enough to pick up cold.

- [ ] **Observed-io rows for the EIGHT screenshots a run actually cites as evidence.** Of
      BCIN-8194's 257 `.png` files, exactly 8 are named by `errors[].screenshot`,
      `verification[].screenshots` or `check_results[].screenshots`. Those are the ones
      `## Verification Detail` points a reader at, so a hash and a presence check on them is
      load-bearing in a way the other 249 are not — and 8 rows is ~4 KB, 3% of the record, so
      the size argument does not touch them. **Its prerequisite is not in `observedIo.mjs`:**
      the cited paths are not one shape. Some are run-relative
      (`scenarios/<id>/screenshots/x.png`), some are bare filenames. Resolving a bare name is
      the guess `stageDeclaredIo.mjs` forbids, and here it fails *quietly* — a `declared:false`
      row can never raise a violation, so a wrong resolution lands as `present:false` and reads
      as evidence loss that never happened. **Fix the executors to cite one path shape first.**
- [ ] **Nothing measures the durable record's size, and the ~100 KB budget is prose.** It is
      the constraint the screenshot decision rests on, and BCIN-8194's record is already
      **103,476 bytes** — over it. A gate would fail on day one, so this needs to be a reported
      number (the dashboard is the obvious home) rather than a ratchet.

## Deviations

### First pass

- **The capture gap got its OWN run.json key**, not a `{captured:false}` variant of
  `operator_request` as planned. A second shape under one name would be read as a request by
  anything testing the key's presence — and `report.mjs` and the dashboard's projection both
  do exactly that.
- **No `declared:true` promotions at all.** The plan proposed `test_plan` →
  `test_progress.md`; that path does not exist (`progressPlanningStage.mjs:63` writes
  `.staging/test_progress/<shard-id>.md`, and a shard id is not knowable before the stage
  runs). Exactly the guessed path `stageDeclaredIo`'s own header forbids.
- **The `materialize` seam does not reach this skill.** `TEST_SPAWN_OUTPUT_MODE` is used by
  `lib/spawn-from-manifest.mjs` and two other skills; qa-browser-test has no wiring to it. The
  verification route became "drive `runStage.mjs` against a temp copy of a real run", which is
  what `bcin8194Compat.e2e.test.mjs` already does — and which the second pass reused
  throughout.
- **The llm sweep is scoped by STAGE, not `(stage, attempt)`**, unlike qa-plan-orchestrator's.
  Dispatching and resuming processes resolve the attempt independently from `events.jsonl`, so
  the narrower scope would leave earlier attempts' calls reading `dispatched` forever.
- **A B3 premise was fixed upstream mid-flight.** `main`'s `13f3bdb2` covers the INPUT side;
  `observedIo.mjs` covers the OUTPUT side. Additive, not overlapping — but **the previous
  handoff's "440 of 458 undeclared" is no longer the baseline** and must not be quoted as
  something those PRs closed.

### Second pass

- **The screenshot arithmetic was wrong in the conservative direction, and the exclusion
  survives more strongly.** The earlier estimate — "~300 rows at ~200 bytes would roughly
  double it" — costed the *trace row's* payload against a short path. Measured on
  `20260728T100433Z-e4466533`: **257** `.png`, paths **163–232 chars**, one pretty-printed
  ledger entry **~521 bytes** (low by 2.6×), so **+133,980 bytes** onto a record already at
  **103,476** → **237,456, or 2.29×**. The record is also already *at* the ~100 KB budget
  rather than under it.
- **Size turned out not to be the strongest argument, and the strongest one was missing.**
  The durable record exists to outlive `output/` being cleaned — but a screenshot's row is
  only useful while the screenshot exists, and it survives neither event. It would file 134 KB
  of hashes of absent files, permanently and unfalsifiably, in the one tier that can never be
  regenerated. While `output/` is intact the dashboard's disk walk already lists every one of
  them with size and mtime.
- **`saveState` for the two post-completion stages was a no-op in substance, and was preserved
  anyway.** Measured against a temp copy of the real run: the save wrote back a `task.json`
  identical apart from `updated_at` and a **byte-identical** `run.json`, and
  `reconcileFromDisk` — the one substantive change on the entry path — persists itself
  (`reconciler.mjs:409`) before `loadState` re-reads. The handlers still call `saveState`
  before throwing, exactly as `dispatchFinalReportSpawn` does, because `liftSkippedToPending`
  is applied in memory *after* the reconcile and is not self-persisting. That makes the change
  provably state-neutral rather than probably so.
- **The sweep exclusion did NOT go away, contrary to what this handoff predicted.** It is
  downgraded from load-bearing to a backstop and kept, because two live paths still close
  normally and would be swept: `github_issues` (harmless only while it records no llm call —
  not that module's business to depend on), and `repro_report`'s no-manifest branch. That
  branch also still **returns** rather than throwing: a run with nothing to re-verify writes no
  manifest, and a signal carrying `null` would hand the orchestrator `SPAWN_MANIFEST: null`.
- **The conversion trades a stage `close` for a `spawn_pause` step, and that is fine.** Nothing
  resumes a post-completion stage — they are not in `STAGE_ORDER` and have no `task.stages`
  entry at all. Measured to cost nothing: the stage rollup takes attempts from the COST channel
  (`events.jsonl`) and these stages bracket no lifecycle events, so the reserved row reads
  `ran:false, outcome:not_run` either way and the gate still returns
  `finalized pass 0 violation(s)`. stdout, exit code and the five declared io rows are
  unchanged.
- **The `## Verification Detail` gap was smaller than reported, not larger.** "3 of 23
  scenarios carry structured verification" was really *3 evidence rows across 2 scenarios*,
  and 7 of the 21 silent ones never ran. Quote **14 of 16** as the executor gap.

## Gotchas & landmines

- **Four repo gates push back, and every one was obeyed rather than loosened — twice now.**
  - *Module-size ratchet (200 lines).* Permits **no** growth in an already-oversized module and
    has no "accept growth" path. First pass: `stageTrace.mjs` sat at exactly 200, so its io half
    moved to `stageIoRecords.mjs`. Second pass: `verificationEvidence.mjs` hit **203**, and the
    run-wide coverage roll-up moved to `coverageEvidence.mjs` — that seam was chosen because the
    two blocks answer the same question at different grains, render into different sections, and
    share **not one helper**, which is where the old "they belong together" header was weakest.
  - *Trace ratchet.* `appendTrace` calls per module are a FLOOR, so **moving** a call reads as
    deleting instrumentation. It refuses `--update` in that state by design — loosening must
    arrive as a hand edit to `baseline.json`.
  - *Facade re-exports are rejected.* Importers must point at a symbol's physical home
    (`finalReportBuilder` imports `formatCoverageEvidenceSection` from `coverageEvidence.mjs`,
    not through `verificationEvidence.mjs`).
  - *`SKILL.md` line budget (620).*
- **`lib/run-trace/` is NOT under the module-size or trace ratchets.** Their scopes are
  `skills/qa-plan-orchestrator/scripts` and `skills/qa-browser-test/scripts` only
  (`test-support/qpo-ratchet/scopes.mjs`). Budget for extraction in the skills; `lib/` is free.
- **`npmPrefixIsolation.test.mjs` fails with `status: null` under a full parallel sweep** and
  passes in isolation on both the branch and `main`. That is the saturated-host child-kill class
  the pre-push hook's own header describes — not a regression. Re-run it alone before believing it.
- **A gate passing over an empty expectation set reads `pass, 0 violations`** — identical on
  screen to a clean run. Any future "0 phases" ledger is an instrumentation failure.
- **A committed `run_report.json` is served verbatim when newer than the trace**, with a cyan
  "committed report" badge and no warning. The "no pipeline is registered" notice fires only on
  the *recompute* path. This is why the original empty-ledger bug survived.
- **Pipeline and cost channel are ONE fact** in `tools/run-dashboard/skillRegistry.mjs`.
  Registering a pipeline without its channel is worse than registering neither.
- **The trace is append-only and written live.** These changes affect what FUTURE runs record.
  BCIN-8194 cannot be retro-instrumented.
- **GitHub's `MERGEABLE` is pairwise against `main` only.** All four second-pass PRs reported
  `MERGEABLE / CLEAN` individually; that says nothing about the four together. Merge a stack
  into a scratch worktree first and run the suites there — done for this stack, clean.
- **New swallowing catches must be registered** in `silentFailureInventory.test.mjs`'s
  `ACCEPTED` map with a reason, or the build fails.

## Next command to run

```bash
node tools/run-dashboard/server.mjs --port 4317
```
