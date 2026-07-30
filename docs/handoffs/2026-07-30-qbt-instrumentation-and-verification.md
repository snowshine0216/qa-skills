# Handoff — qa-browser-test instrumentation, verification detail, and the phase ledger

Successor to `docs/handoffs/2026-07-30-dashboard-ledger-and-relative-rundir.md`. That
handoff left four items; this one left five, and a second pass closed all five while
FINDING two more. A third pass closed those two, a fourth closed the two filed-not-done,
and a **fifth** has closed the one the fourth pass's probes found — the session pin. Each
pass has found more than it was sent for, and the fifth is no exception: **four items are
open** — three filed by its own probes, one carried forward — and one of the new ones is a live
secret-exposure surface.
Read the Deviations section before quoting any number from earlier passes: the third pass
corrected four of them, including the "8 cited screenshots" this document's own Remaining
list was built on.

## Goal

Close the previous handoff's remaining items (2–4) plus two the operator raised (a
misrendered phase ledger, and a report that stated conclusions without stating how anything
was verified); then, in a second pass, close this handoff's own five; then, in a third, the
two that pass found and deferred — the unmeasured durable-record size, and observed-io rows
for the screenshots a run cites; then, in a fourth, the two items filed-not-done above,
which collapsed into one prompt block making three false promises and hiding a fourth; then,
in a fifth, the session pin — the last thing in a unit prompt that still depended on an env
var no dispatched subagent receives.

**The running theme, now four passes deep:** a generated prompt that names `$SOMETHING` is
making a promise the dispatch path cannot keep. The screenshot dir, the session name, and
(still open) the credentials were all the same defect wearing different clothes. When reading
any prompt block, the question to ask is not "is this correct?" but "who sets this, and does
that channel reach a subagent?" — under the `claude` runtime the answer for `openclaw.env` is
always no.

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

**Fourth pass** — one PR, closing both of this handoff's filed-not-done items:

- **PR #547** `claude/screenshot-block-contract` — the Screenshot Location block stops
  promising what it cannot deliver. Merge `aba96415`.

**Fifth pass** — one PR, closing the session pin:

- **PR #549** `claude/session-pin-literal` — the unit's playwright-cli session stops being an
  env var. Also fixes `--no-headless`, which is not a flag.

`main` had moved 10 commits by the time this was ready, and touched the SAME byte-stability
snapshot and `scenarioRunnerV2.test.mjs` from the other side (as PR #545 did to the fourth
pass). Merged in — auto-merged clean, no conflict — the three merge-touched suites re-run first,
then everything re-verified on the merged tree in `.claude/worktrees/scratch-pin-merge`:
**15,958 vitest tests passed, 0 failed** (four scoped batches, see Deviations), the isolation
gate, 105 bats assertions, 13 cleanup-stray checks, and both ratchet scopes clean.

`main` had moved 7 merges by the time the FOURTH pass was ready, including a `model:` field added to the
same two `.agent.md` files. Merged in and resolved (`drafts/inbox.md` only, append-vs-append,
both sides kept), then **re-verified on the merged `main` in a scratch worktree**: 4820
qa-browser-test tests pass, both ratchet scopes clean, the byte-stability snapshot green
alongside PR #545, which touched the same snapshot from the other side.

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
- **Credentials now exist, but ONLY in this worktree's gitignored `.env`** (operator-supplied
  2026-07-30: `QA_APP_URL`, `QA_LIBRARY_DEFAULT_URL`, `QA_LIBRARY_DEFAULT_USER=mstr1`,
  `QA_LIBRARY_DEFAULT_PASS`). They are in no other worktree, not in `~/.qa-skills/.env`, and
  not in a login shell — a fresh clone still cannot run an authenticated unit without asking
  again. The environment is live: `tec-l-1183620.labs.microstrategy.com` answers, mailpit on
  `10.23.33.67:8025` answers 200, and an unauthenticated session lands on `/auth/ui/loginPage`.
  **Two traps when logging in.** (1) The host serves a self-signed cert, so a session must be
  opened with a JSON config setting `browser.contextOptions.ignoreHTTPSErrors` and
  `launchOptions.channel: "chrome"`. There is no `open` FLAG for it, but there is no need to
  pass `--config` either: it **defaults to `.playwright/cli.config.json`** (note `.playwright/`,
  not the `.playwright-cli/` log dir), so one gitignored file at the worktree root makes every
  bare `open` — including the ones inside generated prompt blocks — work on labs hosts. Write it
  first in a fresh worktree; it is gitignored and will not be there. (2) A SUCCESSFUL login
  *may* print a `TimeoutError` from the submit's own wait racing the navigation — wait ~8s and
  probe `location.href` before believing it failed, because retrying spends a real attempt
  against a ~5-failure account lockout. The fifth pass's probe saw **no** TimeoutError on a
  successful login, so treat the error as possible-but-not-expected: verify `location.href`
  either way rather than waiting for that signature.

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

**FOUR items are open** — three newly filed by the fifth pass's own probes, plus one carried
forward from the fourth. The session-pin item this section used to carry is closed below.
Item 1 is the one to do next: it is the same "env var reaches nothing" defect class the third,
fourth and fifth passes each closed one instance of, but it is the instance that must NOT be
fixed the same way.

- [ ] **The credentials line names `$QA_LIBRARY_DEFAULT_USER` / `$QA_LIBRARY_DEFAULT_PASS`,
      which a Claude-dispatched unit does not have — and rendering the literal is FORBIDDEN
      here.** `buildPlaywrightSkillRef` (`scenarioRunner.mjs`) emits
      `` Credentials: `$QA_LIBRARY_DEFAULT_USER` / `$QA_LIBRARY_DEFAULT_PASS` ``, and
      `BROWSER_UNIT_REQUIRED_ENV`'s own header explains why the value must never be
      interpolated: manifests are serialized into the run dir, so a literal writes a plaintext
      secret to disk and inverts `stripPasswords`. So the screenshot-dir/session-name fix does
      not transfer. What the block owes the unit is **where to get the value**, not the value:
      the repo's own `.env` + `lib/env.mjs` loader, named as a step. Measured: the fifth
      pass's probe executor could not log in from the prompt alone and needed an
      out-of-band note telling it to source `.env`, so the authenticated half of that probe
      does not yet prove the prompt is self-sufficient — only that everything else is.
- [ ] **`playwright-cli fill … --submit` ECHOES the filled value into its own stdout**, so
      a password lands verbatim in the executor's Bash transcript no matter how carefully the
      unit avoids printing it. Reported unprompted by the fifth pass's probe executor, which
      had kept the value out of its result JSON, its findings and its report, and flagged that
      the CLI's `Ran Playwright code` block contained it anyway: `.fill('<the real
      password>')`. No `--quiet`/`--raw` suppression for that echo is documented anywhere in
      the skill tree. This is the login flow every browser unit runs, so it is not hypothetical
      — decide between a suppression flag, a redirect, or `key Enter` after a bare `fill`,
      and note that the last of these is what the block's own fallback branch already does.
- [ ] **`bin/strategy-test-run capture-finding` fails `RUN_NOT_ACTIVE` unless `begin` ran
      first, and the Preflight block does not say so.** The block hands the unit a
      `capture-finding` command against `STRATEGY_TEST_RUN_DIR` as though the run were live;
      the fifth pass's probe hit `{"ok":false,"error_code":"RUN_NOT_ACTIVE"}` on its first
      capture and had to work out `begin <feature> --runs-root <root> --json` itself. In a real
      run Stage 1 has already begun the run, which is why this has stayed invisible — but a
      unit whose findings all fail to store loses every durable observation from that unit,
      silently, since the exit code is piped in the taught invocation.
- [ ] **Still not done, carried from the fourth pass:** the parallel-mode divergence where the
      manifest's env pins `attempts/<gen>/screenshots` while the prompt's citation contract
      names canonical `scenarios/<id>/screenshots`. The fifth pass's probe ran the parallel
      shape and its two units cited `scenarios/<id>/screenshots/…`, both resolving to real
      files — so the prompt half is self-consistent; it is the env half that disagrees, and it
      only matters under `SUBAGENT_RUNTIME=copilot`.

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

## Fourth pass (with evidence)

Closes both of this handoff's filed-not-done items. They turned out to be one defect in one
prompt block, and the filed description of the second one was wrong in the reassuring
direction.

- [x] **Item 1 decided: STOP PROMISING.** "Widen the sandbox for a declared run dir" was never
      an option we hold. `playwright-cli` is a third-party CLI and its allowed roots derive
      from **the cwd of the process that OPENED the session** — not the repo root, not anything
      qa-browser-test can declare. The repo-root framing in the inbox is the common case of
      that rule, not the rule. `screenshotBlock()` now teaches the failure instead of promising
      it away, and the "do NOT rely on the audit" sentence kept its place and finally got its
      reason: the sweep never reaches `.playwright-cli`, it RENUMBERS what it moves, and it
      repairs the new name into `errors[].screenshot` alone, for run-dir-root strays alone.
- [x] **Item 2 was NOT a probe artifact — and it is worse than filed** (the handoff guessed a
      persistence problem; there is nothing to persist). Measured on a real executor:
      `printenv QA_BROWSER_SCREENSHOT_DIR` and `printenv QA_BROWSER_PW_SESSION` both printed
      nothing and exited 1 on the **first** Bash call AND on a **separate later** one. The
      hypothesis this handoff offered — that manifest-dispatch differs from hand-dispatch — is
      false on this runtime and was the first thing checked: SKILL.md forwards `task` verbatim
      and the Agent tool takes no env, so the manifest's `openclaw.env` block has **no channel
      at all** to a Claude-dispatched subagent. Under `copilot`, applying it is `runSubagent`'s
      job; that is unverifiable from this machine and is not claimed. The block now renders the
      literal absolute directory and names no env var.
- [x] **A third defect, unfiled and the most dangerous of the three: `cd ""` exits 0.** With the
      variable unset the `cd` guard added to stop screenshots escaping to the repo root was
      silently leaving the shell *at* the repo root. Verbatim: `cd_exit=0`,
      `pwd_after=<worktree root>`. It is gone — with a literal absolute path there are no
      relative filenames to contain, which is all the `cd` was ever for.
- [x] **A fourth, found by the verification probe and confirmed against the binary by hand: a
      refused `--filename` EXITS 0.** It prints `File access denied: … is outside allowed
      roots`, writes no file, and returns status **0** — so `|| fallback`, `set -e` and `$?`
      all read a refusal as a success and the run cites a PNG that does not exist. The block
      now mandates `test -f` after every capture as the only reliable detection, and
      `mkdir -p`s its own destination (the probe following the fallback verbatim had to invent
      that directory). **Method note that nearly produced a wrong answer:** `cmd | tail -3;
      echo $?` reports **tail's** status. The first measurement was made that way and had to be
      redone with a redirect before the exit code meant anything.

### How it was verified

Same standard as the two contracts before it — a real `qa-scenario-executor` on a prompt from
the current `buildScenarioPrompt`, then the run directory read from disk rather than the
agent's report taken on trust. Three dispatches:

1. **Baseline, before any change**, unauthenticated login page: produced the `printenv`/`cd ""`
   measurements above. Landed 2 PNGs correctly anyway — by hardcoding the absolute path off the
   run dir in the prompt, i.e. by ignoring the block.
2. **Normal case, after the change, AUTHENTICATED against the live Library** (the operator
   supplied credentials mid-session, so this pass was not restricted to the unauthenticated
   surface the earlier ones were). One login attempt, `status: pass` 4/4, contract followed
   literally on the first try, `any_workaround_used: "none"`, both citations resolve to real
   files on disk, no strays at the worktree root.
3. **Sandbox case**, run dir under `/private/tmp` **outside** the allowed roots — the case the
   filed item is actually about. The refusal fired, the fallback recipe worked verbatim, and
   the two PNGs landed at their cited paths. This dispatch is what surfaced the exit-0 trap.

Credentials went into the gitignored `.env` only; `.env.example` already carried the
placeholders.

### Deviations

- **TWO tests were ALREADY RED ON `main`, both confirmed by stashing this branch's work and
  running against a clean HEAD.** The third pass's "combined tree green" covered neither.
  - `scenarioRunnerV2.test.mjs`'s byte-stability snapshot — PR #532 changed the prompt and
    never regenerated it. **Fixed here**, because this change touches the same prompt.
  - `runPhase0.test.mjs` › `CONCURRENT_RUN_BLOCKED guard` › *does not block when FQPO_RUN_KEY
    matches the already-active task.run_key*, failing with `PHASE_0_BLOCKED: Runtime setup for
    jira must have pass status.; Runtime setup for jira must explicitly mark the canonical
    route as approved.` **NOT fixed** — it is qa-plan-orchestrator, untouched by this pass, and
    it reads like a machine-state dependency (the test drives real runtime setup against a temp
    dir) rather than a code defect. Left red exactly as found, and named here so the next pass
    does not spend a cycle believing it caused it.
- **A full `npm test` reports ~10 failures on this host, and all but one are load, not code.**
  Across three full runs the set drifted — `defects-analysis`, `fix-tracker`,
  `fix-script-failure`, `qa-plan-gap-miner` — but **every one of them passed when re-run
  alone**, and none of those skills imports anything this branch touched (checked by symbol).
  The `npmPrefixIsolation.test.mjs` gotcha generalizes: a full-repo vitest run spawns 50-60
  workers on this machine and any test that shells out to a subprocess can be killed under
  that load. The **`qa-plan-gap-miner`** pair (`run.boundaryProposals`, `run.missingFindings`)
  failed in **3 of 3** full runs and passed in 3 of 3 isolated runs — that is a reproducible
  load dependency rather than a coin flip, and worth fixing at some point in that skill.
  **Always re-run a failure alone before believing it**, and prefer `npm test`
  (`./test-all.sh`, four gates, never short-circuiting) over a bare `npx vitest run` — the
  bare form short-circuits nothing but also runs none of the other three gates.
- **`skills/qa-browser-test` had ZERO failures in the merged-tree run** (1309 files, 15960
  tests passing overall). That is the scope this pass actually changed.
- **The block moved to a new module rather than growing in place.** `unitPromptBlocks.mjs` was
  at 164/200. More to the point, the first attempt kept the pair in `scenarioRunner.mjs` and
  the ratchet fired on a file the gotchas list does not mention: **`scenarioRunner.mjs` is
  itself an accepted oversized module (baseline 592) and `buildScenarioPrompt` an accepted
  oversized function (baseline 54)** — accepted means frozen, not free. Moving
  `outputAndScreenshotBlocks` into `screenshotLocation.mjs` took three imports with it and left
  `scenarioRunner.mjs` at **581**, below its own baseline.
- **`SKILL.md` was at exactly 620 of its 620-line cap.** The first edit put it at 624. Every
  sentence added had to be folded into existing lines; the `screenshots/` bullet at line 60 was
  rewritten in place at identical length.
- **PR #532's "every `.png` the prompt shows carries the prefix" guard caught this change
  twice** — once on the fallback's staging path (exempted, because `<allowed-root>` is a
  placeholder the executor must substitute and the `mv` on the next line lands it under the
  prefix) and once on an `echo "SCREENSHOT LOST: 001-login.png"` message. The second was fixed
  by changing the message rather than weakening the guard: a bare `.png` in quotes is exactly
  what that rule exists to catch.
- **The `outputDir`-less branch now emits NO Screenshot Location block**, where it used to emit
  one naming the env var. With no run dir there is no absolute location to name, and the old
  text resolved to `/001-login.png`. No production call site takes that branch.
- **Not done, deliberately:** the parallel-mode divergence where the manifest's env pins
  `attempts/<gen>/screenshots` while the prompt's citation contract names canonical
  `scenarios/<id>/screenshots`. Rendering canonical literally makes the prompt self-consistent
  and matches where `auditScreenshots` sweeps, but it changes behavior for a copilot-runtime
  parallel run. Recorded rather than absorbed.

## Fifth pass (with evidence)

Closes the session pin. The decision the item left open — thread the lane into
`buildScenarioPrompt`, or re-render the block per request in the manifest builder — was
settled by a constraint neither option's description mentioned; see Deviations.

- [x] **The bootstrap block names its session as a LITERAL, and no env var at all.**
      `buildSessionBootstrapBlock({ headless, sessionName })` renders the name into the
      liveness grep, the `open`, and the `PLAYWRIGHT_CLI_SESSION` export, and **throws** when
      given no name — the failure moved from the executor's shell (where the `${VAR:?}` guard
      fired on every unit) to the builder, where a prompt that cannot pin a session cannot be
      built. It also rejects a name outside `[A-Za-z0-9_-]`, because the name is interpolated
      into a `grep -qE` pattern and a double-quoted shell word.
- [x] **One value decides the session, for both the prompt and the manifest.**
      `unitSessionName(runDir, laneSession)` — lane if lane-parallel, else the run's base
      session, with an EMPTY lane counted as no lane rather than a session named `""`.
      `buildScenarioManifest`'s inline ternary now routes through it, and every prompt-building
      path resolves the same call before building, so the two cannot disagree.
- [x] **A prompt rendered for the wrong lane is refused, not dispatched.** Entries carry
      `promptSession`; `buildScenarioBatchManifest` calls `assertPromptSessionMatches` per
      request. That one guard covers both ways a lane-parallel dispatch can render the wrong
      literal — building prompts before lanes are assigned, and `canaryWaves` reassigning a
      lane *inside* the builder, after the prompt exists. No production caller supplies
      `canaryWaves`, so the guard is what makes the first one that does fail loudly.
- [x] **Object-creator units were fixed too, not just scenario executors.** They are dispatched
      the same way and hit the same abort; both `buildObjectCreatorPrompt` and
      `buildPageBuilderPrompt` now pass `deriveSessionName(runDir)`, byte-equal to their own
      request env. Fixing only Stage 6 would have left Stage 5 aborting.
- [x] **A second defect in the same block, found by probing the binary rather than reading the
      docs: `--no-headless` is not a playwright-cli option.** `open --help` lists `--headed`.
      Passing `--no-headless` prints `Unknown option: --headless`, opens **NOTHING**, and
      **exits 0** — the same exit-0 trap class as a refused `--filename`, so the bootstrap read
      as successful and every later call answered "is not open". It survived because only the
      `headless: false` branch emits it. Fixed in **four** places, one of them a real CLI call
      rather than prompt text: `buildSessionBootstrapBlock`, `buildSessionPreflightBlock`,
      `buildPlaywrightSkillRef`'s prose note, and `ensureLanesAuthed.mjs:107`, which ran
      `open --no-headless` for every lane in headed mode. Five tests asserted the broken
      string; each was rewritten to assert `open --headed` **and** the absence of the old one.

### Deviations

- **The choice between the two options was decided by `dispatch-batch`, which neither option's
  description mentions.** Threading looked like it needed only a two-line reorder in
  `v3ExecutionDispatch` (it did), but `dispatchBatch.revalidatePrompts` **rebuilds** every
  pending prompt with `laneSessions: []` *deliberately* — prep's round-robin is not trusted
  (CRITICAL-1) — and then hash-checks the rebuild against prep's frozen `prompt_sha256`. Baking
  the lane into the prompt text makes prep's prompt (lane-assigned) and dispatch's rebuild
  (no lane → base name) differ, so **every parallel replay would have thrown
  `prompt drifted` on a batch where nothing drifted.** The fix is a new
  `laneSessionFor` option to `buildExecutionRequests` that supplies each unit's STORED `r.lane`
  before the rebuild. That is strictly better than the old shape as well as necessary: a
  PARTIAL replay now rebuilds on the frozen lane rather than a re-round-robined one.
  Re-rendering in the manifest builder — the other option — would have meant either string
  surgery on an opaque prompt or making `prompt` a thunk, and `buildScenarioManifest` is an
  accepted-frozen 59-line function with no room for either.
- **The existing partial-replay test is what proved it**, not a new one:
  `dispatchBatch.test.mjs`'s "a partial replay dispatches each remaining unit on its ORIGINAL
  prep-time lane" already drives prep → dispatch end to end, so it exercises the hash path.
  It was extended to assert the dispatched **prompt text** names each unit's lane, since the
  env assertions it already had cover only orchestrator-side bookkeeping under the `claude`
  runtime.
- **`buildScenarioPrompt` is NO LONGER an accepted oversized function** — the fourth pass's
  extraction dropped it under 50 and it was pruned from the baseline, so the gotcha below
  quoting "baseline 54" is stale. It fired at **52** here. The fix was to move the explanation
  ABOVE the function, where it does not count, keeping one line of code inside.
- **The ratchet fired four times and every fix was compression, not a baseline bump.**
  `dispatchBatch.mjs` (603) and `scenarioRunner.mjs` (592) are both accepted-oversized, so the
  comment volume this repo's style invites is exactly what breaks them: the first draft was
  +12 and +2 lines of pure prose. Three rounds of reflowing got both back under. Budget
  comment lines like code lines in these two files.
- **`sessionName` is required only when there is nothing to derive from.** It defaults to
  `deriveSessionName(outputDir)`, which is correct for the serial path and byte-equal to the
  manifest — so the ~36 test call sites passing a real `outputDir` needed no edit at all, and
  the ~36 passing `''` were fixed by 5 edits to shared `OPTS`/`opts()` constants. A hard
  requirement would have churned 58 call sites for no safety the batch-manifest guard does not
  already provide.
- **The byte-stability snapshot was regenerated deliberately, and the diff inspected**: 7
  insertions, 12 deletions, entirely inside the Browser session block. The third pass's own
  gotcha is that PR #532 changed this prompt and left the snapshot red on `main`; this one was
  regenerated in the same commit as the change that moved it.
- **The self-signed cert needs no prompt change after all — `playwright-cli --config` defaults
  to `.playwright/cli.config.json`.** The handoff's Environment note says a session "must be
  opened with a JSON config" and that there is no flag for it, which reads as a per-prompt
  problem; but `open --help` shows the default path, so a single gitignored
  `.playwright/cli.config.json` at the worktree root (`launchOptions.channel: "chrome"`,
  `contextOptions.ignoreHTTPSErrors: true`) makes the bootstrap's bare `open` work on labs
  hosts. Verified directly before the probe: `goto` reached
  `/MicroStrategyLibrary/auth/ui/loginPage` with no `ERR_CERT_AUTHORITY_INVALID`. The file is
  gitignored rather than committed — disabling cert validation repo-wide is the operator's
  call, not a skill default.
- **`buildSessionPreflightBlock` still names `$QA_BROWSER_PW_SESSION`, deliberately.** A grep
  will find it and it is not an oversight: that block is run by the **orchestrator**, not a
  dispatched subagent, so the "no channel" argument does not apply to it — and it has no
  `runDir` parameter to derive a name from, while being an accepted-frozen 74-line function with
  no room to grow. It also has no production call site at all; SKILL.md tells the orchestrator
  to run it. What WAS fixed there is the `--headed` flag, which is wrong regardless of who runs
  it. If it is ever wired up, give it a `sessionName` the same way — and note SKILL.md's own
  "close the base session" step had the same shape and was corrected to name
  `run.json.pw_session_name`, which is the field that actually holds it.
- **The `runPhase0` `CONCURRENT_RUN_BLOCKED` test is NOT permanently red — it is load-sensitive
  like the rest, and this pass measured it PASSING.** The fourth pass called it red on `main` and
  suspected "a machine-state dependency"; on a quiet host, in a batch of 779 files, it passes.
  So it belongs with the `qa-plan-gap-miner` pair rather than in its own category, and the fourth
  pass's advice to leave it alone was right for the wrong reason. Nothing to fix.
- **Batching the suite beats running it whole on this host, and gives a STRONGER result.** A full
  `npm test` here reports ~9 failures, every one of them load. Run in four scoped batches on an
  otherwise-idle host the same tree gives **15,958 passed / 0 failed**: `skills/qa-browser-test`
  4822, `lib` + `test-support` 3160, `skills` minus those two scopes 7823 (incl. `runPhase0`), and
  `skills/qa-plan-gap-miner` alone 153. Plus the isolation gate, 105 bats assertions, 13
  cleanup-stray checks, and both ratchet scopes. Prefer this shape when you need a number you can
  quote; `npm test` remains the right command for "did I break a gate", since it is the only thing
  that runs all four without short-circuiting.
- **Two of the replacement `--no-headless` assertions banned the WORD, not the flag — and one of
  them passed by accident while asserting the old broken behavior.** The browser-ref note names
  `--no-headless` on purpose, so an executor does not "correct" `--headed` back to it; a blanket
  `not.toContain('--no-headless')` therefore failed on the very warning that prevents the defect
  (same shape as `attach --cdp`, permitted only inside a do-not warning). Worse,
  `playwrightSkillRef`'s *"includes --no-headless when headless is false"* kept **passing** after
  the fix, because the warning text contains the string it was looking for — a green test
  asserting a behavior that no longer existed. Both now pin the flag never being PASSED
  (`not.toMatch(/open\s+--no-headless/)`) plus the warning being present. The full run caught
  this; the targeted per-file runs did not, because I had not re-run `playwrightSkillRef` after
  editing the note it covers.
- **Re-running a failure "alone" while another full suite is in flight is not isolation.** The
  two `qa-plan-gap-miner` suites failed with 20-second timeouts on a re-run that overlapped the
  merged-tree gate — 15 vitest workers were already up. That measured the host, not the tests.
  Check `ps aux | grep '[v]itest'` returns nothing before believing an isolated run.
- **`pkill -f 'npm test'` matched MY OWN POLLING SHELLS and cost the better part of an hour.**
  A background poller whose command line is `… npm test > $SP/full2.txt …; grep …` contains the
  literal string `npm test`, so a broad `pkill -f` killed the watcher along with the watched — and
  the harness then relaunched the wrapper, starting the suite over. The symptom was a `test-all.sh`
  whose `etime` kept resetting to under two minutes while a log file sat unwritten for fifty, which
  reads exactly like a mysterious auto-restart. There was no hook and no retry loop; it was
  self-inflicted. **Never `pkill -f` a pattern that appears in your own tooling's command line**:
  target the leaf (`pkill -f 'node .*vitest/dist'`), or get the PID from `ps` and kill that.

### How it was verified

Same standard as the three contracts before it — real `qa-scenario-executor` dispatches on
prompts from the current `buildScenarioPrompt`, then the run directory read from disk rather
than the agents' reports taken on trust. **TWO units, because one unit only proves bootstrap:**
a shared session means the second unit finds the first one's browser, so both were pinned to
the SAME lane session (`qa-PIN-PROBE-w1`, the parallel shape) and dispatched sequentially.
Authenticated against the live Library.

- **Unit 1 opened it.** `printenv QA_BROWSER_PW_SESSION; echo "exit=$?"` as the FIRST Bash
  call printed nothing and `exit=1` — the fourth pass's measurement reproduced on a third and
  fourth executor. Pre-bootstrap `playwright-cli list` showed no such session; the anchored
  guard fell through and `open` ran. `status: pass` 4/4, ONE login attempt.
- **Unit 2 reused it.** Pre-bootstrap `list` showed `- qa-PIN-PROBE-w1:` `status: open`; the
  executor traced the block under `set -x` and confirmed the `open` line never executed.
  `location.href` read **without navigating** was
  `…/MicroStrategyLibrary/app` — the page unit 1 left behind, with `hasLoginForm=false` and
  `mstr1`'s own favorites rendered. **No second login**, so the run spent exactly one attempt
  against the ~5-failure lockout budget. `any_workaround_used`: none reported.
- **Both used the literal verbatim** — asked directly whether they derived, guessed, shortened
  or invented any part of the name, both said no and quoted it character-for-character. That is
  the whole point: the fourth pass's two executors, given the same block with the env var,
  improvised names.
- **Read from disk:** 4 `verification[]` entries per unit across `cli` and `dom_probe`, every
  cited screenshot run-relative under `scenarios/<id>/screenshots/` and present on disk, and
  the PNGs opened and inspected (unit 2's shows the authenticated Library home grid).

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
- **The ratchets guard ACCEPTED violations too, and the gotcha list under-described them.**
  `scenarioRunner.mjs` is an accepted oversized module at **592**. `buildScenarioPrompt` was an
  accepted oversized function at 54 and **is no longer baselined at all** — the fourth pass's
  extraction brought it into compliance and it was pruned, so it now has the plain 50-line
  limit and 52 is a NEW violation (the fifth pass hit exactly that). Read the baseline file,
  never this list, for a current number. A baselined violation is FROZEN, not free, and adding
  four lines of comment to either is a regression with no accept path. Budget for THREE
  ratchets: the 200-line module rule, the 50-line function rule, and every already-accepted
  number in the scope's OWN baseline — `test-support/qbt-ratchet/baseline.json` for qbt
  (42 modules, 34 functions), `test-support/qpo-ratchet/baseline.json` for qpo. Reading the
  qpo file for a qbt question shows an empty result and invites the wrong conclusion.
- **`npm run ratchet:qbt` does NOT catch a baseline that has gone STALE.** It reports
  regressions only; `test-support/tests/qbtRatchetGate.test.mjs` is the gate that fails when
  an entry reaches compliance and was not pruned. A change that SHRINKS a baselined function
  below 50 lines therefore passes the ratchet command and fails the suite. Fix with
  `npm run ratchet:qbt -- --update`, and check the diff is a pure deletion.
- **`skills/qa-browser-test/SKILL.md` sits at exactly 620 of its 620-line cap**
  (`skillMdLineCount.test.mjs`). Anything added must be folded into an existing line.
- **`cd ""` exits 0 and does not move.** Any prompt recipe of the form `cd "$SOME_VAR"` is a
  silent no-op when the variable is unset, leaving the shell wherever it already was — usually
  the repo root, i.e. the exact place such guards are written to avoid.
- **`playwright-cli screenshot` refuses a path outside its allowed roots and still EXITS 0.**
  No file is written; the error is text on stdout only. `|| fallback`, `set -e` and `$?` all
  read it as success. Assert the file with `test -f` after every capture.
- **`playwright-cli open --no-headless` is NOT A FLAG — it opens nothing and EXITS 0.** The
  option is `--headed`. `--no-headless` prints `Unknown option: --headless`, registers no
  browser, and returns 0, so the bootstrap reads as successful and every later call answers
  "is not open". Third member of the exit-0 family in this skill, after a refused `--filename`
  and `cd ""`. Grep for it before adding any headed path; four sites carried it, including a
  live `ensureLanesAuthed` CLI call.
- **`playwright-cli --config` defaults to `.playwright/cli.config.json`** (note: `.playwright/`,
  NOT the `.playwright-cli/` log directory). One gitignored file at the worktree root with
  `launchOptions.channel: "chrome"` + `contextOptions.ignoreHTTPSErrors: true` makes a bare
  `open` work against the self-signed labs certs, so no prompt needs a `--config` flag. Config
  applies at OPEN only — an already-open session must be closed and reopened, not reconfigured.
- **`playwright-cli fill … --submit` prints the filled value in its own `Ran Playwright code`
  block.** A unit that never echoes a password still leaks it into its Bash transcript. Filed
  in Remaining; assume any `--submit` on a password field is a disclosure until that is fixed.
- **`cmd | tail -n; echo $?` reports TAIL's exit status, not the command's.** This produced a
  wrong reading of the above before it was redone with a redirect. Use `cmd >file 2>&1; echo $?`
  whenever the exit code is the thing being measured.
- **A stale vitest SNAPSHOT can sit red on `main` unnoticed** — PR #532 changed the prompt and
  never regenerated `scenarioRunnerV2.test.mjs.snap`. Before assuming a failure is yours, stash
  and run the test on a clean HEAD.

## Next command to run

In a fresh worktree, link `node_modules` and write the gitignored playwright config first —
neither is there, and without the second every browser probe dies on the self-signed cert:

```bash
ln -s /Users/xuyin/Documents/Repository/qa-skills/node_modules node_modules
```

Then, for Remaining item 1, see the whole family of env vars a unit prompt still names, so the
next fix covers the set rather than one more instance:

```bash
grep -rn '\$QA_[A-Z_]*' skills/qa-browser-test/scripts/lib --include='*.mjs' | grep -v test
```

Every hit is a promise to a subagent that inherits no environment. The screenshot dir and the
session name are gone; what remains is `$QA_LIBRARY_DEFAULT_USER` / `$QA_LIBRARY_DEFAULT_PASS`,
which must NOT be resolved the same way — the value would be serialized into the manifest on
disk. Name the source, not the secret.

The dashboard is unchanged by this pass. If you need it, check nothing already owns the port
before believing what the page shows (`ps aux | grep '[r]un-dashboard'`), then start on a port
nothing has ever used: `node tools/run-dashboard/server.mjs --port 4331`.
