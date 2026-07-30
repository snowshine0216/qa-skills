# Handoff — qa-browser-test instrumentation, verification detail, and the phase ledger

Successor to `docs/handoffs/2026-07-30-dashboard-ledger-and-relative-rundir.md`. That
handoff left four items; this one left five, and a second pass closed all five while
FINDING two more. A third pass has now closed those two as well, so **nothing this document
tracks is open**. Read the Deviations section before quoting any number from earlier passes:
the third pass corrected four of them, including the "8 cited screenshots" this document's
own Remaining list was built on.

## Goal

Close the previous handoff's remaining items (2–4) plus two the operator raised (a
misrendered phase ledger, and a report that stated conclusions without stating how anything
was verified); then, in a second pass, close this handoff's own five; then, in a third, the
two that pass found and deferred — the unmeasured durable-record size, and observed-io rows
for the screenshots a run cites.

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

**Third pass** — the two Remaining items, ordered by risk. Both closed:

- **PR #531** `claude/durable-record-size` — the budget stops being prose.
- **PR #532** `claude/screenshot-citation-shape` — the executor cites ONE path shape.
- **PR #534** `claude/cited-screenshot-observed-io` — rows for the cited screenshots. Needs #532.

All three merge cleanly together, verified in `.claude/worktrees/scratch-merge-check` with
the suites and both ratchet scopes run **there**, for the same reason as the second pass.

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

**Nothing is open.** The two items the second pass found and deferred are both closed; what
they turned up that was NOT in the original description is recorded under Deviations.

Two things were noticed in passing and are filed rather than done. Neither blocks anything.

- [ ] **`playwright-cli screenshot --filename=` enforces an allowed-roots sandbox** limited to
      the repo root and `<repo>/.playwright-cli`, while `screenshotBlock()` tells the executor
      to pass the full absolute `$QA_BROWSER_SCREENSHOT_DIR` path. That works only while the run
      directory sits under the repo root — the normal case — and breaks for an `FQPO_RUN_DIR`
      override, an eval sandbox or a temp dir. Found by the real executor dispatched to verify
      #532, which worked around it by writing into the repo root and `mv`-ing, i.e. exactly the
      audit-sweep that block warns against relying on. Filed in `drafts/inbox.md`.
- [ ] **Env vars exported in one Bash tool call do not persist to the next** in this harness —
      only cwd does. `screenshotBlock()`'s `cd "$QA_BROWSER_SCREENSHOT_DIR"` recipe depends on
      the variable surviving. Same inbox entry.

## Third pass (with evidence)

- [x] **The ~100 KB budget is now a measured number, per run** (PR #531). WHERE it belongs was
      the real question, and the answer is *not in the report*: the durable record IS the run
      report verbatim, so a size field inside it describes the file that contains it — writing
      the measurement makes the file longer than the measurement says. The only way to make it
      true is a fixed-width placeholder patched after serialization, which is a second way to
      produce one file; and it would be absent from every record already on disk under the same
      no-retro-fill rule `generated_at` obeys, so the number would be missing precisely on the
      historical runs whose growth is the interesting reading. It is measured at both boundaries
      instead — `generateRunReport` returns `recordBytes` off the exact string it wrote (one
      string, now serialized once and handed to both copies), and `indexIo`'s `readDurable`
      counts the bytes it already holds for the parse, so every record on disk gets a number for
      free. **Reported, never gated**, exactly as the item said. Surfaced as an L1 **Record**
      column and on both `runReportCli` triage lines. Measured `103,476` for BCIN-8194 through
      `collectIndexRows`, through the live dashboard API, and in the L1 DOM.
- [x] **The executor cites ONE path shape** (PR #532) — the prerequisite, and it had to land
      first. Verified the way the `verification[]` contract was: one real `qa-scenario-executor`,
      prompt from the **current** `buildScenarioPrompt`, live environment. **6 of 6 citations
      resolve run-relative**, including `check_results[].screenshots`, against **5 of 5 broken**
      before. Scope stated plainly: one scenario, scoped to the *unauthenticated* login page,
      because `QA_LIBRARY_DEFAULT_PASS` is still not set on this machine.
- [x] **Observed-io rows for the cited screenshots** (PR #534). `citedScreenshots.mjs` records a
      citation only if it NAMES A LOCATION — relative, POSIX, one `/`, no traversal or dot
      segment, no backslash — and **refuses a bare name rather than resolving it**, because every
      run already on disk predates #532 and the trace is append-only. Verified against the real
      run: the 5 bare citations from `campaign_c22ad905:master` produced a loud WARN naming every
      one and **no rows**; the 3 run-relative ones resolved with `present: true`, real sha256 and
      real byte counts; every row `declared: false`, so the gate's claims are unchanged.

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

### Third pass

- **The citation count was 10, not 8, and there were THREE shapes, not two.** Measured across
  every `result.json` on `20260728T100433Z-e4466533`: **13 citations over 10 distinct paths**.
  The shapes are run-relative under `scenarios/`, run-relative under `objects/`, and bare —
  the `objects/` family was missed because this handoff's own count looked only at
  `scenarios/`. Do not quote "8".
- **The cause was narrower and more fixable than "the paths are not uniform".** All **5** bare
  citations came from `check_results[].screenshots`, the one field the contract described
  *nowhere* while showing examples for the two beside it. `errors[].screenshot` had a
  run-relative example and obeyed it 5/5; `verification[].screenshots` had a **bare** example
  and was unpopulated on that run, so it had not yet done damage — it would have, as soon as
  PR #519 got executors populating it. An example is what an executor copies, so the mixed
  shapes were not an inconsistency in the prose, they WERE the instruction.
- **The same block carried a screenshot directory that does not exist.** The note read
  `<runDir>/screenshots/<scenarioId>/` while `$QA_BROWSER_SCREENSHOT_DIR` named the real
  `<runDir>/scenarios/<id>/screenshots` — two locations in one prompt, one false, and its
  test asserted the false one. Now derived from the run dir plus the citation prefix, so it is
  byte-equal to the env var by construction. Fixed in #532 as the same defect class.
- **The narrow variant costs more than "~4 KB, 3%" — 531 bytes per entry, measured.** 5,673
  bytes if all 10 resolved (5.5% of the record), 2,655 for the 5 that resolve today. The
  conclusion is unchanged because the only comparison that decides anything is the 133,980
  bytes / 2.29x the bulk would cost, but do not re-quote the old estimate.
- **The function-size ratchet fired, not the module one.** `scenarioOutputBlock` hit **53
  against a limit of 50** once `check_results` gained its example, so `resultShapeJson` was
  extracted. Budget for BOTH ratchets: the 200-line module limit is the one the gotchas
  section names, and it is not the only one with no accept path.
- **`lib/run-trace/` being outside the ratchets paid off exactly as predicted.** PR #531 is
  almost entirely `lib/`, and `viewModel.mjs` at 1034 lines absorbed its field with no
  extraction at all. The two skill-side CLI modules stayed under their baselines.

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
- **A dashboard instance on the port you want may be MONTHS-old and answer normally.** This
  pass lost a cycle concluding a new field "did not take": `--port 4319` printed *"Port 4319 is
  already in use"* to a log nobody read, the request went to a 9:37AM instance, and
  `durable_bytes` came back `undefined` — indistinguishable from a code bug. `ps aux | grep
  run-dashboard` first, or start on a port nothing has ever used. The handoff already said
  "restart it from a checkout that has the merge"; the sharper rule is **read the startup line
  and confirm it says `run-trace dashboard on …`**, not the in-use warning.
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

Check nothing already owns the port before believing what the page shows — see the gotcha
above; this cost a cycle in the third pass.

```bash
ps aux | grep '[r]un-dashboard'
```

Then, on a port nothing has ever used:

```bash
node tools/run-dashboard/server.mjs --port 4331
```

The **Record** column on the L1 timeline is the third pass's user-visible output. BCIN-8194's
qa-plan-orchestrator runs read `71.4 / 66.1 / 20.9 / 20.0 KB` newest-first, which is the
growth trend the per-run shape exists to show.
