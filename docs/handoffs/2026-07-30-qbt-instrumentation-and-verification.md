# Handoff — qa-browser-test instrumentation, verification detail, and the phase ledger

Successor to `docs/handoffs/2026-07-30-dashboard-ledger-and-relative-rundir.md`. That
handoff left four items; this one left five, and a second pass closed all five while
FINDING two more. A third pass closed those two, a fourth closed the two filed-not-done,
a fifth closed the session pin, a sixth closed the credentials line and the
secret-exposure surface beside it, a seventh closed the unverified `capture-finding`, an
eighth closed the parallel-mode screenshot-dir divergence, a **ninth** closed the one item that
pass left behind, a **tenth** closed the one the ninth's own sweep filed, an **eleventh** closed
the tenth's, and a **twelfth** has closed the eleventh's — `run.capture` now has a writer, and on
this host it turns the C3 error-channel block ON in every future run.
**TWO items are open, and NEITHER is a code change.** One needs a working credential (the value
in this worktree's `.env` is rejected by the live host, and one failed login is already spent
against the ~5-failure lockout); the other is a design question about what should feed C2. Both
are specified at the end of this document under "Remaining after the twelfth pass". The ninth enforced the
session-name budget (declared and documented for two passes with nothing checking it, so every
lane of a long-named run silently half-failed) and then found that Stage 5.5's three
orchestrator-run builders open sessions no guard could reach; the tenth **retired two of the three
and guarded the third**, and found while doing so that nothing writes `run.preflight` at all; the
eleventh **retired the whole `run.preflight` channel** and proved the retirement is a byte-for-byte
no-op on every prompt a real run produces. Read Remaining before assuming the C3 capture signal
works — it does not, and that is now stated in the code rather than contradicted by it.
Read the Deviations section before quoting any number from earlier passes: the third pass
corrected four of them, including the "8 cited screenshots" this document's own Remaining
list was built on — and the sixth corrected the filed description of the disclosure item,
which named the wrong cause and recommended a "fix" that leaks identically.

**The env-var theme is now CLOSED, and it did not end the way the first five passes' pattern
predicted.** Four instances were found; three were fixed by rendering the literal (screenshot
dir, session name, and the session name again for object-creator units). The fourth — the
credentials — could not be, because the value is a secret and the prompt is written to disk.
The generalisable rule is therefore not "render the literal" but **"a prompt may name anything
the unit cannot derive, provided naming it is not itself the harm"**: a path, a directory and
a session name are free; a password is not, so the prompt names *where the password lives*
instead. When the next `$SOMETHING` turns up, ask which of those two cases it is before
reaching for either fix.

## Goal

Close the previous handoff's remaining items (2–4) plus two the operator raised (a
misrendered phase ledger, and a report that stated conclusions without stating how anything
was verified); then, in a second pass, close this handoff's own five; then, in a third, the
two that pass found and deferred — the unmeasured durable-record size, and observed-io rows
for the screenshots a run cites; then, in a fourth, the two items filed-not-done above,
which collapsed into one prompt block making three false promises and hiding a fourth; then,
in a fifth, the session pin; in a sixth, the credentials — the last thing in a
unit prompt that still depended on an env var no dispatched subagent receives, and the one
instance that could not be fixed by rendering the value; and finally, in a **seventh**, the
`capture-finding` call every unit was taught to make and never told to check.

**The running theme, now closed after five passes:** a generated prompt that names `$SOMETHING`
is making a promise the dispatch path cannot keep. The screenshot dir, the session name (twice)
and the credentials were all the same defect wearing different clothes. When reading any prompt
block, the question to ask is not "is this correct?" but "who sets this, and does that channel
reach a subagent?" — under the `claude` runtime the answer for `openclaw.env` is always no.
The follow-up question, which the sixth pass had to add: **"and is naming the value itself the
harm?"** If no, render the literal. If yes, render where the value lives.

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
  env var. Also fixes `--no-headless`, which is not a flag. Merged as #549 + #550.

**Sixth pass** — one PR, closing the credentials line and the disclosure beside it:

- **PR #553** `claude/credentials-source-block` — the block names where the credentials LIVE,
  never the value. Also `--raw` on every password fill and `press` for `key`.

`main` had NOT moved when this was ready — the only two commits ahead were this branch's own
#549/#550 merges, so the merge was a content no-op. Full verification ran on the merged tree.

**Seventh pass** — one PR, closing the unverified `capture-finding`:

- **PR #557** `claude/session-pin-literal` — the taught capture asserts that it stored, and
  says what a failure obliges. Also gives `RUN_NOT_ACTIVE` a message worth reading.

**Eighth pass** — one PR, closing the last carried item:

- **PR #558** `claude/session-pin-literal` — the manifest names the same screenshots directory
  the prompt does, and the attempt-scoped helper that named the other one is deleted.

**Ninth pass** — one PR, closing the last item in this document:

- **PR #562** `claude/session-pin-literal` — the session-name budget stops being a declaration.

**Tenth pass** — one PR, closing the item the ninth pass filed:

- **PR #569** `claude/session-pin-literal` — the session-name budget reaches the PROSE paths too.

`main` had moved **10 commits** by the time this was ready and every one of them was under
`docs/prompts/` (BCIN-8194 eyeball/backtest prompts) — nothing this pass changed, and for the
first time in this document's history `drafts/inbox.md` did not even appear in the merge. Merged
in with no conflict, then re-verified on the merged tree in
`.claude/worktrees/scratch-prose-budget`.

`main` had moved 8 commits by the time the NINTH pass was ready (qa-plan-orchestrator traceability +
BCIN-8194 eyeball prompts) and touched nothing this pass changed; the merge auto-resolved with
no conflict, `drafts/inbox.md` included for once. Re-verified on the merged tree in
`.claude/worktrees/scratch-budget-check`: `npm test` there is **16,080 vitest passed / 0
failed** (1,318 files) plus the isolation gate, bats and cleanup-strays — **all four gates
green**, the second fully clean full run in this document's history. Both ratchet scopes clean.

`main` had moved 6 commits by the time the EIGHTH pass was ready and touched none of the same files;
`drafts/inbox.md` conflicted append-vs-append (both sides kept, plus a nested stash artifact
from the pre-push hook that had to be unwound by hand). Re-verified on the merged tree in
`.claude/worktrees/scratch-lane-check`.

`main` had moved 5 commits by the seventh pass (qa-plan-orchestrator's collapse gate
plus an inbox append) and did not touch anything that pass changed. Merged in — auto-merged
clean, no conflict — then re-verified on the merged tree in
`.claude/worktrees/scratch-capture-check`.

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
  again. **A dispatched unit no longer needs to be told where they are** (sixth pass): the
  prompt resolves and names the file. But that file's presence at the worktree root has a
  side effect on an unrelated suite — see the `runPhase0` gotcha — and `lib/env.mjs` will not
  find it from a *different* worktree, since `loadDotenv` resolves only against the main
  checkout. Two `.env` lookup orders coexist in this repo; both gotchas below say which. The environment is live: `tec-l-1183620.labs.microstrategy.com` answers, mailpit on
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

The eighth pass closed the last CARRIED item — the parallel-mode screenshot-dir divergence,
open since the fourth pass. Its filed description said the divergence "only matters under
`SUBAGENT_RUNTIME=copilot`"; measuring it showed the attempt directory was a dead end under
every runtime, which is why the fix was to move the env rather than the prompt.

**The ninth pass closed the last item — see "Ninth pass" below — and its own closing sweep
found ONE new one, filed honestly rather than shipped as "nothing is open".** The original
item's filed description is kept intact underneath because the measurement in it is the only
end-to-end observation of this failure, and because the "why it was not fixed here" paragraph
is what made the ninth pass's placement decision cheap.

- [x] **Stage 5.5's three ORCHESTRATOR-RUN builders open sessions that no guard can reach.**
      *Closed by the tenth pass — see "Tenth pass" below. The answer was NOT uniform across the
      three: two were retired and one guarded, and the item's own framing ("these three are the
      same cluster") is what made that worth stating. The filed description is kept intact
      underneath because its placement reasoning is what made the decision cheap.*
      The ninth pass's budget guard covers every *code* path that opens a session. It does not
      cover the *prose* path: `SKILL.md:546` tells the orchestrator to open each `lane_sessions[]`
      entry by hand via `buildEditorOpenCommands` / `buildSaveAsProbeCommands` (lanePreflight.mjs),
      and `SKILL.md:576` to run `buildSessionPreflightBlock` (sessionBootstrap.mjs) once before
      Stage 6. All three have **no production code caller** — only their own tests — so the
      orchestrator is the executor, and Stage 5.5 runs **before** `ensure-lanes-authed` (step 2),
      which is the first thing that would refuse an over-budget name. So a run whose feature
      segment exceeds 11 chars still gets over-budget lane browsers opened at Stage 5.5, in the
      exact half-failed state this document spent a pass on; the guard just means the run dies
      loudly a step later instead of grinding on.
      **`buildSessionPreflightBlock` is the sharper half of it.** It takes no `sessionName`
      parameter at all — it interpolates `$QA_BROWSER_PW_SESSION`, the last block in the skill
      that names an env var — so there is nothing for `assertSessionNameFits` to check even in
      principle. The fifth pass documented that env var as deliberate (the ORCHESTRATOR runs the
      block, so the "no channel to a subagent" argument does not apply), and that reasoning still
      holds; what it did not consider is that the same absence makes the block unbudgetable.
      It is also an accepted-frozen 74-line function, so a `sessionName` parameter is not a
      one-liner.
      **Decide the shape before writing:** these three are the same cluster — builders whose
      output a human pastes — and the choice is whether to give them a real code caller (which
      routes them through the guards for free), to guard their inputs where SKILL.md's prose
      hands them over, or to retire them the way the eighth pass retired `attemptScreenshotsDir`
      and Task 9 retired `buildLaneAuthBlock`. Check first whether Stage 5.5 is still run at all:
      a builder with no caller and no recent run may be documentation of a retired step.

- [x] **NOTHING IN THIS REPO WRITES `run.preflight` — CLOSED by RETIRING the channel, eleventh
      pass.** Filed by the tenth; the eleventh checked `run.capture` in the same breath as
      instructed, and the answer turned on what it found there.
      **There is no asymmetry in the writers — neither key has one.** `decidePreflightOutcome`
      AND `decideCaptureCapability` both have zero production callers; across all 182 `run.json`
      on this host, `preflight` and `capture` are present in ZERO. So `c3Enabled` is false in
      every run too, and the C3 error-channel block has never reached a prompt either. The
      asymmetry is elsewhere, and it is what decided the shape: **the preflight's inputs are
      hand-counted live observations (how many concurrent editors opened, whether two concurrent
      Save-As succeeded) that no automated step can produce; the capture's inputs are
      machine-derivable** — `playwright-cli` 0.1.8 ships both a `console` and a `network` verb.
      **Retired, and the rule was satisfied for BOTH halves of what it decided** — something else
      already does each job, in code, behind the guard:
      - *degraded lanes*: `resolveLaneAccounts` falls LOUD to one serial lane and
        `assertSessionNameFits` refuses the whole plan before the first CLI call.
      - *persistence*: `scenarioPersists` would have gated the probe on the scenario's own save
        steps, and in the one real corpus that is **2 of 115** dispatched scenarios — BCED-4819's
        scenario-72 and scenario-74. Both already carry the assertion the probe would have added,
        in the QA plan's own steps: *"save the dashboard, reload, and re-read"* and *"save, close,
        and reopen from a fresh session and re-read"*. The dirty-flag half is additionally carried
        by the C1 invariant oracle — the reservoir article
        `xf_post_save_dirty_flag_clearing_atomic_with_persistence` is emitted as 6 APPLIED
        invariants into real `invariants.json` files, on the one Phase-2 channel fed at both ends.
      The probe's isolation premise is gone too: it Save-As'd a scratch copy so concurrent
      same-account lanes could not corrupt the canonical object, and lanes now hold DISTINCT
      accounts by construction.
      **The one real persistence defect this area ever found was NOT found by this code.** The
      BCED-4819 xverify run's *"Ctrl+S reported success but a fresh reload showed only 26 pages"*
      came from a hand-driven probe; grep its `.dispatch/*.task.txt` and not one contains the
      probe block. Its lesson lives where it belongs — in the plan-authoring knowledge and the
      "Ctrl+S is unreliable, use the File menu" repo memory.
      **Gone:** `decidePreflightOutcome`, `buildScratchGcCommands`, `planEndOfRunScratchGc`,
      `renderPersistenceProbeBlock`, `scenarioPersists`, `scratchPrefix`,
      `deriveScratchObjectName`, the `preflight` params, both `run.preflight` reads, and the
      `scratch_gc.json` write (present in 0 run dirs on this host). Retirement guards in the
      style of Task 9's now assert each export is `undefined`.
      **Verified as a retirement, deliberately without a browser probe** (the bar the operator
      set): all 153 scenario prompts of the BCED-4819 xverify run were rebuilt through the
      production path (`derivePhase2PromptOpts` -> `buildScenarioPrompt`) before and after, and
      the two corpora are **byte-for-byte identical** — including for a caller still passing the
      dead `persistenceProbeEnabled` flag, which is pinned by a test. The documented behaviour
      still happens: scenario-72/74's rebuilt prompts still carry their save/reload steps.
      16,168 vitest passed / 0 failed, 4 gates green, from a scratch worktree on the merged tree.

- [x] **`run.capture` is dead in exactly the way `run.preflight` was — and it must be FED, not
      retired. CLOSED by the twelfth pass; see "Twelfth pass" below.** The filed description is
      kept intact underneath because its disposition reasoning is what made the decision cheap,
      and because the C2 question it raised turned out to be the load-bearing half.
      Same shape, opposite disposition, and the difference is the whole point of the
      tenth pass's rule. `derivePhase2PromptOpts` reads `capture?.c3Enabled`; nothing writes
      `run.capture`; therefore the C3 error-channel block and the C2 adversarial probes reach
      **zero** prompts.
      **Do not retire it.** Measured: **0 of 119** dispatched scenario prompts on this host
      instruct any console/network error-channel read — not the always-on
      `executionInstructionsBlock`, not `findingsCaptureBlock`, not `transientErrorsBlock`, not
      the exec briefing. Nothing else in the pipeline does this job at all. This is
      `buildSessionPreflightBlock` again: no caller, and still the only thing asserting its
      surface. Deleting it would delete the only runtime error-channel capture the skill has.
      **The work is a capability probe, and it is well-specified**: run `playwright-cli --version`
      and detect the `console`/`network` verbs, call the already-built `decideCaptureCapability`,
      persist the result to `run.json.capture` at execution-stage start. On 0.1.8 both verbs
      exist, so this turns `c3Enabled` TRUE — a real behaviour change in every run, which is why
      it was not bundled into a retirement PR.
      **Decide one thing before writing: C2 is gated on `c3Enabled` and should not be.**
      `renderProbeSections` emits `renderC3ReadLoopBlock()` **and** `renderC2ProbesBlock()` off
      the one flag. C3 is read-only (record console/network errors, report-only). C2 DRIVES THE
      BROWSER — undo/redo, residual sweep of the source, config-dialog open+save — and needs no
      capture capability whatsoever. Feeding `run.capture` as it stands turns both on at once.
      Split them first, or say explicitly why not.
      **This one DOES need the live bar**, unlike the retirement above: dispatch real
      `qa-scenario-executor`s and read the run directory from disk to confirm the C3 block reached
      the prompt AND that an executor actually recorded a console/network defect candidate.
      A prompt that merely CONTAINS the block proves only what the corpus diff above proves.

- [x] **`MAX_SESSION_NAME_LENGTH` is declared, documented, and never enforced — every lane of
      a long-named run silently half-fails.** `sessionName.mjs` exports the constant (17) and
      `named-session.md` has a whole section on it, but neither `deriveSessionName` nor
      `deriveLaneSessionName` checks it, and the only assertion is for ONE fixture that happens
      to fit. **Measured, not reasoned:** a run dir named `lprobe`-but-longer produced
      `qa-lane-probe-run-w1` (20 chars → 107-byte socket path), and TWO real
      `qa-scenario-executor`s were dispatched on it through the production request path. Both
      got `listen EINVAL` from `open`, both saw `playwright-cli list` report `status: open`
      anyway, both had every later call answer "is not open", and both burned their entire
      budget and reported `blocked`. It is the exit-0 family again — fifth member, after a
      refused `--filename`, `cd ""`, `--no-headless` and `key`.
      **Why it was not fixed here:** the obvious guard — throw in `deriveSessionName` — was
      written, and it turned **340 tests across 45 files red**, because that function is a pure
      path helper hundreds of fixtures call with long `mkdtemp` names. That is a separate change
      with its own design question (throw at the pure deriver vs at the dispatch boundary that
      actually opens a browser; refuse vs deterministically shorten), and folding it into a
      screenshot-directory PR would have made both unreviewable. The guard was reverted whole;
      `git show` the eighth pass's commit for nothing, it is not in the tree.
      **Start by deciding WHERE**, not whether: `ensureLanesAuthed` and `buildSessionBootstrapBlock`
      are the two places a session is actually opened, and neither is on a fixture's hot path.

This document's arc is finished. Nine passes; the first eight were all the same defect —
**a prompt or a manifest promising something the dispatch path cannot keep.** The answer has
three shapes: render the literal (screenshot dir, session name ×2), render where the value
lives (credentials), or delete the second channel entirely (the attempt screenshots dir). Pick
by asking whether naming the value is itself the harm, and whether anything downstream actually
consumes the channel.

**The ninth pass is the FIRST that is not that defect, and it names the next theme.** Nothing
was promised; a budget was *declared and never executed*. The question it leaves behind is
**"this constant or rule is exported and documented — what calls it, and on which input?"**
An exported limit with no call site reads exactly like enforcement and is indistinguishable
from it until something over the line reaches production. `MAX_SESSION_NAME_LENGTH` had a doc
section, a comment deriving the socket arithmetic, and one green test — and enforced nothing
for two passes. Grep for the others before assuming this was the only one (the ninth already
swept `skills/` and `lib/`: 22 other limits, all enforced at a call site — do not re-run it).

**The tenth generalises that theme into the one worth carrying forward: a CHANNEL open at one
end reads as working from either end alone.** Three shapes of it are now on record, and the
question that finds each is different:

1. *Declared, never executed* (ninth) — an exported rule with no call site. Ask: **what calls
   this, on which input?**
2. *Wired, never fed* (tenth, and the open item) — consumers read `run.preflight`, a comment
   asserts a writer, no code assigns it. Ask: **who writes this?** The readers all look correct.
3. *Documented, never run* (tenth) — SKILL.md instructing the orchestrator to execute a builder
   that nothing calls, at a step whose output nothing can receive. Ask: **who runs this, and
   where does its result go?**

The tenth also adds a rule for what to DO once you find one, because the ninth pass's item
assumed a single answer for three symptoms and there were two: **retire only when something
else already does the job, in code, behind the guard.** No caller is not by itself grounds to
delete — `buildSessionPreflightBlock` had no caller and was the one worth keeping, because it
was the only thing asserting the editor canvas. "Is this reachable by a guard?" is the wrong
question; "does anything else already do this?" is the right one.

**The eleventh pass is the first to apply that rule to a pair, and the pair split.** `run.preflight`
and `run.capture` are the same defect by every structural test — same path, same absent writer, same
silently-false flag — and the right answer for one is deletion and for the other is emphatically not.
What separated them was not "who writes this?" but the two questions that follow it: **can anything
produce this signal automatically, and does anything else already do the consumer's job?** The
preflight failed both (hand-counted confirmations; lane fallback and persistence both covered
elsewhere). The capture passes the first and fails the second in the direction that means KEEP
(a `--version` probe can produce it; nothing else reads the runtime error channels at all).
So: **never dispose of a channel by analogy to its neighbour.** Ask both questions of each end.

**A method note that cost this pass a false green.** The guard written for SKILL.md's stale
`sessionBootstrap.mjs` citation was, on the first try, "every `scripts/**.mjs` path the prose cites
exists on disk". It passed on the actual drift, because the cited module DOES exist — it had simply
stopped defining the function. The assertion has to be on the PAIRING (`fn()` in `path.mjs` → `fn`
is defined there), and that version goes red on the real drift and green after the fix. Both
directions were run. A guard written against a defect you have already fixed will happily assert
nothing; re-break the defect and watch it fail before believing it.

Finally, a method note that earned its place twice in this document: **run the block, do not
read it.** The unscoped-login-selector defect had survived every pass that read this code —
including the fifth, which edited the very same login branch to fix `--headed` — and fell out
in one execution against the live host. The block was not subtly wrong; it completed, printed a
diagnostic, and left the session on the login page.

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

## Sixth pass (with evidence)

Closes the credentials line (item 1) and the disclosure beside it (item 2). Item 2 was taken
on because it lives in the very recipe item 1 rewrites — and because probing it first, as the
prompt for this pass insisted, showed the filed description was wrong twice over.

- [x] **The block names the SOURCE — not the variable, and not the value.**
      `credentialsSource.mjs` resolves the gitignored `.env` and
      `buildCredentialsBlock` renders a runnable
      `if [ -z "${QA_LIBRARY_DEFAULT_PASS:-}" ]; then set -a; . "<abs path>"; set +a; fi`
      followed by the `${VAR:?}` guards. The literal that gets rendered is the **path**, which
      is not a secret; the value never enters the prompt. Verified from an empty environment
      (`env -i`): the emitted step alone yields `USER=[mstr1]`, a non-empty pass, and the URL.
- [x] **The resolution order is worktree-first, and that is not a detail.**
      `lib/env.mjs`'s `loadDotenv()` resolves a relative `.env` against the **main** worktree
      root by design (issue #366 — one shared file for every worktree). Measured here, that is
      the wrong file: the main checkout's `.env` carries Jira/Feishu/Jenkins keys and **no
      `QA_LIBRARY_*` at all**, while this worktree's carries exactly those. So the resolver
      walks worktree → main checkout → `~/.qa-skills` and takes the first that **DEFINES**
      every name rather than the first that merely exists (a name present but blank does not
      count — a blank password burns a login attempt). That order is `jira-env.sh`'s, which
      already had this right; naming `lib/env.mjs` as the loader, as the filed item suggested,
      would have resolved to a file without the credentials in it.
- [x] **Placement decided: the prompt block, plus ONE row in SKILL.md — and the reason is not
      symmetry.** Under `SUBAGENT_RUNTIME=claude` the prompt is the unit's *only* channel;
      SKILL.md is read by the orchestrator, and the orchestrator side is already covered **in
      code** by `assertRequiredEnv(manifest, process.env)`, which throws before the first
      dispatch naming every unsatisfied var. Duplicating an enforced gate in prose would add a
      second place to be wrong. What SKILL.md *did* owe is a note that this env family resolves
      to a source rather than a literal — otherwise the next reader sees three env vars fixed by
      "render the literal" and applies it to a password. One table row, folded to hold the
      620-line cap.
- [x] **Item 2 was mis-filed, and its recommended fix leaks identically.** The handoff blamed
      `--submit` and pointed at the block's bare-`fill`-then-Enter fallback as the shape that
      "already avoids it". Measured against the binary on a throwaway local page: a **bare
      `fill` echoes the value too** — the echo is `fill`'s own `Ran Playwright code` output,
      nothing to do with `--submit`. Switching to the fallback would have changed nothing.
- [x] **The actual suppression is `--raw`, which the item said did not exist.** It is a
      documented global option (`--raw  output only the result value`). Measured:
      `fill … --submit --raw` prints **zero** occurrences of the value, still fills, and still
      submits (`document.getElementById('p').value` and the form's own `submitted` flag both
      confirmed). Now passed on every password fill — the two prompt blocks, `login.md`'s three
      recipes, and `ensureLanesAuthed.mjs`, which is a **real CLI call**, not prompt text.
- [x] **A third disclosure vector, found while checking the second: `snapshot` prints the
      password and `--raw` does NOT cover it.** The a11y snapshot renders every textbox's
      value, `type=password` included — `- textbox "pass" [ref=e4]: <the real password>` —
      inline in stdout, or into `.playwright-cli/<page>.yml` when the CLI writes it to a file.
      Scoping the snapshot to the form element does not help either. Recorded in `login.md`
      with the rule that follows from it: snapshot BEFORE filling, never while a password field
      holds a value. The documented login flow was already in the safe order; a debug snapshot
      after a failed submit is the exposure.
- [x] **`playwright-cli key` is not a command, so the submit fallback had never once
      submitted.** `key "Enter"` exits 1 with `Unknown command: key`; the verb is `press`.
      Fixed in the preflight block and in `ensureLanesAuthed.mjs`. Two tests were pinning the
      broken form — one asserted `block.includes('key "Enter"')` and was **green** on a
      fallback that could not work. `waits.md` had recorded this exact verb trap on an earlier
      run; the qa-browser-test side had simply never applied it. Fourth member of the
      "reads-as-success" family, after a refused `--filename`, `cd ""`, and `--no-headless`.

### How it was verified

Same standard as the four contracts before it — a real `qa-scenario-executor` on a prompt from
the current `buildScenarioPrompt`, then the run directory read from disk rather than the
agent's report taken on trust. **One unit**, which is enough here: the session-sharing question
was settled by the fifth pass, and the open question was solely whether the prompt is
self-sufficient.

**The bar was that the executor logs in with NO out-of-band note, and it did.** The dispatch
carried the generated prompt verbatim and nothing else — no hint about `.env`, no credentials.

- `status: pass`, **4/4** steps, **ONE** login attempt against the ~5-failure lockout budget.
- Read from disk: 4 `verification[]` entries across `dom_probe` and `screenshot`, both cited
  screenshots run-relative under `scenarios/<id>/screenshots/` and present.
  `002-authenticated-home.png` opened and inspected — it renders `mstr1`'s **own** Favorites
  (37) and the navbar account control, so the session is genuinely authenticated rather than a
  cached shell.
- **Asked directly afterwards**, the executor quoted the load step character-for-character,
  said it came from the prompt, and confirmed it invented no part of it. It also volunteered
  that it never checked `printenv` rather than guessing an answer.
- **Leak check across everything it wrote:** the password appears in the generated prompt 0
  times, nowhere under the run dir, and nowhere in `.playwright-cli/`.

**Suites, on the merged tree in `.claude/worktrees/scratch-cred-check`** — a scratch worktree,
which for once is not just hygiene: this worktree's own `.env` breaks an unrelated
qa-plan-orchestrator test (see Gotchas), so a clean gate reading has to come from a checkout
without one. `npm test` there: **16,010 vitest passed / 4 failed**, plus the isolation gate,
62 bats assertions and the cleanup-stray checks all green. All four failures are the
**documented `qa-plan-gap-miner` load pair** (`run.boundaryProposals` ×3,
`run.missingFindings` ×1) — re-run alone with zero vitest workers up, that scope is
**153/153**. `runPhase0`'s `CONCURRENT_RUN_BLOCKED` test passes **4/4** there. Both ratchet
scopes clean. Scoped batches over the branch beforehand: qbt **4864**, `lib` + `test-support`
**3160**, skills-minus-those-two **7803**, gap-miner **153**.

### Deviations

- **`scenarioRunner.mjs` had no room at all, so the block moved out.** It sits at its frozen
  baseline of 592 exactly, and an accepted violation permits **no** growth. `buildPlaywrightSkillRef`,
  `renderEnvBlock`, `formatExecutorEnvPool` and `ROLES` moved to `browserEnvBlocks.mjs`, taking the
  module to **525** — the same play the fourth pass made with `screenshotLocation.mjs`. The test
  that imports the moved function was repointed at its physical home, since facade re-exports
  are rejected.
- **The ratchet fired three times and every fix was compression.** `ensureLanesAuthed.mjs`
  crossed 200 (205, then 201) and `buildSessionPreflightBlock` grew 74 → 79 → 75 — all of it
  **comment**, exactly the failure mode the fifth pass warned about. No baseline was bumped.
- **`buildScenarioPrompt` does ONE piece of I/O now, deliberately, and the explanation lives
  ABOVE the function** where it does not count against the 50-line limit. `opts.credentials`
  injects a fixed `{path, defines}`; the fallback resolves it rather than requiring the opt,
  because a call site that forgot to pass it would render a prompt with **no** credentials
  section — which is the silent-promise failure this whole item is about. Every snapshot test
  MUST inject, or it pins a machine-specific absolute path.
- **The byte-stability snapshot was regenerated deliberately and the diff inspected**: 10
  insertions, 1 deletion, entirely the credentials line. Nothing else in the prompt moved.
- **A new swallowing catch was registered rather than converted.** `credentialsSource.mjs`'s
  `RETURN_NULL` is in `silentFailureInventory`'s `ACCEPTED` map with its reason: for "can a
  unit source credentials from this file?", an unreadable candidate and one that does not
  define the names are the same answer, and throwing would fail prompt construction — and so
  the whole dispatch — over an unreadable stray dotfile.
- **`buildSessionPreflightBlock` still names `$QA_BROWSER_PW_SESSION` and the credential vars
  directly, deliberately and for the fifth pass's reason:** it is run by the ORCHESTRATOR,
  which does have them, and it has no production call site. Only its `--raw`/`press` defects
  were fixed there, which are wrong regardless of who runs it.
- **Object-creator prompts were NOT given a credentials block.** Unlike the session pin, they
  emit no credentials line to be wrong: `objectCreatorBuilder.mjs` declares
  `requires_env` and renders nothing about credentials. Stage 5 units that hit a login page
  follow `login.md`, which now carries the `--raw` rules. If a Stage 5 unit is ever measured
  failing to authenticate, the block is `buildCredentialsBlock` and it is one call away.

## Seventh pass (with evidence)

Closes the `capture-finding` item. The three options the item offered — teach `begin` in the
prompt, have Stage 1 guarantee it, make `capture-finding` self-begin — were all wrong, and
finding out why was the whole of the design work.

- [x] **The premise held, and it made every "begin" option unnecessary.** Stage 1 opens the
      run at `initStage.mjs:41` (`beginStrategyTestRun`, which throws on all four child-failure
      modes), and — the half the item did not mention — the FIVE stages that build unit prompts
      each re-assert `status === active` through `assertStrategyTestRunUsable` **before a prompt
      exists**: `execution`, `object_creation`, `test_plan`, `review`, `knowledge_save`. That is
      exactly `capture-finding`'s own precondition, checked twice, so the run is live in
      production and Stage 1 needs no help. **Nothing was added that begins a run.**
- [x] **Self-begin was the dangerous option, not the convenient one.** `runBinding.mjs`'s own
      header records why: BCIN-8194 recorded nothing for days precisely BECAUSE `RUN_NOT_ACTIVE`
      was treated as "nothing to do". Teaching the CLI to open a run on demand erases the one
      signal the whole `assertStrategyTestRunUsable` + `rebind` machinery exists to keep loud,
      and replaces a visible failure with a fresh empty store that `knowledge_save` never
      finalizes. Teaching `begin` in the prompt is the same hazard with a manual step.
- [x] **So the defect is that the unit never looked at the answer** — and that is reachable with
      the run fully active. `RUN_NOT_ACTIVE` is only the loudest member: a payload missing a
      schema key, an unreadable finding file, malformed JSON and a disk error all drop the
      finding just as silently. `captureFindingCommand.mjs` now renders ONE asserted recipe,
      shared by the Preflight preamble and both Stage 6 blocks so a prompt cannot teach two
      forms of the same command.
- [x] **It asserts the EFFECT, not the exit code, and REDIRECTS rather than pipes.**
      `grep -q '"stored":true'` is the same reasoning that produced `test -f` after every
      screenshot — this skill has a measured family of commands that fail and still exit 0, and
      the standing answer is to check what the command was supposed to DO. `> <file> 2>&1`
      rather than a pipe, because `cmd | tail` reports TAIL's status, which is what made the
      old form read as success unconditionally. The output still has to be READABLE —
      `error_code` is the entire diagnosis — so the failure branch `cat`s it.
- [x] **The marker obliges something, and the prompt says what.** `FINDING NOT STORED` means:
      do not retry, do **not** run `strategy-test-run begin` (with the reason, so a unit does not
      reinvent it), put the lost finding's own `finding` and `why` text plus the `error_code`
      into `observations[]`, and keep testing — a capture failure is instrumentation, never a
      test result. `observations[]` is committed with the unit's result, so that is the only
      place the observation survives at all.
- [x] **`RUN_NOT_ACTIVE` and `RUN_STATE_CORRUPT` stop echoing their own code as the message.**
      `requireActiveState` passed `info.code` as both code AND message, so the error said
      `RUN_NOT_ACTIVE` and nothing else — which reads as "the run ended" when it means "there is
      no run here". It now names the directory, the missing `run_state.json`, and BOTH repairs,
      because which one applies depends on who is asking: a standalone strategy-test session
      opens its own run with `begin`; a qa-browser-test unit never does, so there it means the
      stored binding is stale and the repair is `rebind`.

### How it was verified

Same standard as the five contracts before it — real `qa-scenario-executor` dispatches on
prompts from the current `buildScenarioPrompt`, then the run directory read from disk rather
than the agents' reports taken on trust. **TWO units, because the bar has two halves:** a
finding written by a unit must be retrievable afterwards, AND a unit whose capture fails must
say so. Authenticated against the live Library, both pinned to `qa-CAPTURE-PROBE`, dispatched
sequentially so the second reused the first's session — **one login attempt total** against
the ~5-failure lockout budget.

- **Unit 1 — the happy path.** `status: pass` 4/4, ONE login attempt, capture reported
  `{"ok":true,"stored":true,...}` and the `grep` guard printed nothing. **Read from disk:**
  `strategy-test/CAPTURE-PROBE/findings.jsonl` holds exactly one record, `capture-probe:local:1:1`,
  carrying the executor's real three-signal login oracle (`#loginForm` absent +
  `[data-feature-id="navbar-account"]` present + href suffix) and a `recorded_at` the CLI
  stamped. Two screenshots present under `scenarios/capture-probe/screenshots/`.
- **Unit 2 — the failure path, on the item's exact shape:** a strategy-test run directory that
  EXISTS but was never `begin`-ed. The marker fired. The executor did **not** retry, did **not**
  run `begin`, quoted the reason back, and reported it in `observations[]` — as
  `FINDING NOT STORED: RUN_NOT_ACTIVE …` **plus a second observation carrying the lost
  finding's own text verbatim**, which is the part that makes the observation survive.
  Steps stayed PASS, as the contract says. **Read from disk:** the `.out` transcript holds the
  new multi-line message naming the directory, `run_state.json`, `begin` and `rebind`; the
  store directory is EMPTY, confirming nothing was silently written elsewhere.
- **The old behaviour, measured for contrast before the change:** the same command against the
  same never-begun directory printed `{"ok":false,"error_code":"RUN_NOT_ACTIVE","message":"RUN_NOT_ACTIVE"}`
  and the taught form ended there — no assertion, no marker, nothing in the result.

**Suites, on the merged tree in `.claude/worktrees/scratch-capture-check`** — a scratch
worktree, for the documented reason that this worktree's own `.env` breaks a
qa-plan-orchestrator test. `npm test` there: **16,032 vitest passed / 7 failed**, plus the
isolation gate and 105 bats assertions. All seven failures are the documented
`qa-plan-gap-miner` load pair (`run.boundaryProposals` ×4, `run.missingFindings` ×3), every one
a 20-second timeout; re-run alone on the same tree that scope is **153/153**. `runPhase0`'s
`CONCURRENT_RUN_BLOCKED` passes there, as the gotcha predicts for a worktree with no `.env`.
Both ratchet scopes clean. Scoped batches over the branch beforehand: `skills/qa-browser-test`
+ `lib` + `test-support` **8,045 passed / 0 failed** (521 files), skills-minus-four-heavy-scopes
**1,947 passed / 0 failed**, `ocu-sanity-test` alone **153/153**.

### Deviations

- **The contract paragraph was rendered TWICE in the first cut and the byte-stability snapshot
  is what showed it.** `buildPreamble` and `findingsCaptureBlock` both emitted it, so an
  assembled Stage 6 prompt printed the same eleven lines in two places. The preamble won the
  paragraph because it is prepended to EVERY unit prompt in every stage while the two capture
  blocks are Stage 6 only; the blocks keep the asserted command and one cross-reference line.
  The assertion that caught it now lives in `scenarioRunnerV2.test.mjs` against the assembled
  prompt — three recipes, one obligation — because neither block alone can see the duplication.
- **The probe dispatched by handing each executor the path of its own prompt file rather than
  pasting 339 lines inline.** The text it read is byte-identical to `buildScenarioPrompt`'s
  output and the file is the only thing either agent was given — no credential note, no
  environment hint. Stated because it is a departure from the earlier passes' verbatim paste,
  and because transcribing a 339-line prompt by hand is a way to verify a prompt you did not
  actually build.
- **Neither unit wrote a `result.json`, and that is a probe artifact rather than a finding.**
  The result's destination is manifest-side (`buildScenarioManifest`'s
  `openclaw.args.output_file`), not prompt-side, so a hand-dispatch has nowhere to write it.
  The `observations[]` evidence above is therefore read off each agent's returned JSON — which
  IS the document `output_file` persists verbatim under a real dispatch — and it is the one
  claim in this section not read off disk.
- **Unit 2 recorded its capture-check `verification[]` entry as `status: pass` with a
  mismatched `expected`/`observed`.** That is my synthetic scenario's fault, not the contract's:
  step 2 was literally "capture a finding", so the executor was reconciling "the step is
  instrumentation, keep it PASS" against a check whose expectation failed. Real scenarios never
  have findings capture as a step. Worth knowing before reading that entry as a contract bug.
- **`skills/qa-plan-orchestrator` + `skills/defects-analysis` reported 5 failures on the branch
  in this worktree**, all pre-existing classes: `runPhase0`'s `CONCURRENT_RUN_BLOCKED` (the
  documented worktree-`.env` gotcha) and four 30s/60s timeouts in subprocess-spawning tests
  (`generateFixture` ×2, `runShLifecycle`, `runShPhaseLogs`) — the saturated-host child-kill
  class. None of those files imports anything this pass touched.
- **A 34-scope vitest batch hit the 10-minute wall while `skills/ocu-sanity-test` printed
  `[OIDC] Complete the login in the browser window … up to 300s`.** That reads exactly like a
  test waiting on a real browser login, and it is not: the scope passes **153/153 in 32s alone**.
  It is a mocked handler's console output plus a saturated host. Split the batch rather than
  chasing it. Killing the workers was done by PID off `ps`, never `pkill -f`, for the fifth
  pass's reason.
- **No ratchet fired.** `captureFindingCommand.mjs` is a new 80-line module;
  `strategyTestPreamble.mjs` went 33 → 47 and `unitPromptBlocks.mjs` 150 → 154, both far under
  200 and neither baselined. `scenarioRunner.mjs` was not touched and stays at 525 against its
  frozen 592. `SKILL.md` was not touched, so its 620/620 cap was never in play — the capture
  contract belongs in the generated prompt, which is the unit's only channel, and SKILL.md is
  read by the orchestrator, which does not call `capture-finding`.
- **`lib/strategy-test/` is outside both ratchet scopes**, so the message change cost nothing
  in budget — the same dividend `lib/run-trace/` paid the third pass.
- **The sixth pass's "env-var sweep is now clean — this returns nothing" was measured on a
  vacuous command.** `grep -rn … skills/qa-browser-test/… | grep -v test` drops every line whose
  PATH contains `test`, and every path under `skills/qa-browser-test/` does — so it returns
  nothing on any tree, before or after any change. The CONCLUSION survives re-measurement
  without the filter (see "Next command to run"), but the evidence for it did not, and this is
  the same failure mode as the fifth pass's green test asserting a behavior that no longer
  existed. A sweep whose result you intend to quote must be run once against a tree you KNOW
  is dirty.

## Eighth pass (with evidence)

Closes the parallel-mode screenshot-dir divergence, carried since the fourth pass. The filed
question — "which half moves, the env or the sweep?" — had a third answer neither option
named: the directory the env pointed at was **a dead end nothing in the repo touched**, so the
env moved and the helper that produced it was deleted.

- [x] **Measured before designing, and the filed premise was too generous.** The item said the
      divergence "only matters under `SUBAGENT_RUNTIME=copilot`". Across the whole repo:
      `buildScenarioManifest` was the ONLY production caller of `attemptScreenshotsDir`;
      `buildExecutionRequests` mkdirs `attempts/<gen>/scratch` and nothing else, so nothing
      CREATED it; `promoteFencedAttempt` copies only `result.json` to canonical, so nothing
      PROMOTED it; `auditScreenshots` targets `unitScreenshotsDir` in its parallel branch too
      (`opts.parallel` only skips the repo-root half), so nothing SWEPT into it; and
      `unitRelativePaths` is generation-blind, so nothing CITED it. A unit that obeyed the env
      under ANY runtime would have lost every screenshot at commit, silently.
- [x] **What a copilot run does today, stated with the uncertainty intact.** `runSubagent` sets
      the variable; the unit's own system prompt — `.github/agents/qa-scenario-executor.agent.md`
      (byte-identical to the `.claude/` mirror) — tells it the task prompt's `## Screenshot
      Location` literal is the source and *"Do NOT expect `$QA_BROWSER_SCREENSHOT_DIR` … to be
      set."* `strategy-test/interaction-skills/screenshots.md` says the same. So a copilot
      parallel run most likely already wrote canonical, exactly like a claude one — **that is
      reasoning from the contracts, not a measurement, and it is not measurable on this machine;
      there is no copilot runtime here.** The hazard was real regardless of which way it
      resolved, which is why the fix did not wait on being able to run copilot.
- [x] **The env half moved.** `buildScenarioManifest` names `unitScreenshotsDir(containerDir)`
      in BOTH branches — byte-equal to the literal the prompt renders, the prefix
      `scenarioOutputBlock` cites, and the directory `auditScreenshots` sweeps into. Three of
      the four already agreed. **The prompt did not change at all**, which is the point: the
      byte-stability snapshot is untouched.
- [x] **`attemptScreenshotsDir` is deleted, not left callerless.** An exported path helper with
      no caller is how the next person wiring parallel artifacts re-creates the divergence, so a
      comment stands where it did explaining why there is no such directory. Fencing still
      covers `result.json`, `usage.json` and `scratch/` — a zombie write to result.json is a
      wrong VERDICT, whereas redispatch runs `closeAndVerifyGone` first, so a zombie has no
      browser left to capture with. `SKILL.md`'s dispatch-contract line, which claimed the env
      is pinned to the attempt dir, was corrected in place at its 620-line cap.

### How it was verified

Same standard as the six contracts before it — real `qa-scenario-executor` dispatches on
prompts from the current `buildScenarioPrompt`, then the run directory read from disk rather
than the agents' reports taken on trust. **TWO units on TWO lanes**, because a single unit
cannot show a lane divergence, and the requests were built through the PRODUCTION path
(`buildExecutionRequests` → `assignLanes` → `buildScenarioManifest`), not hand-rolled.

- Both units `status: pass`, one login attempt each on its own browser (`qa-lprobe-w1`,
  `qa-lprobe-w2`). Unit 1 saw the documented benign `TimeoutError` on the password submit and
  correctly probed `location.href` instead of retrying; unit 2 saw none.
- **Read from disk, not reported:** every file under `scenarios/` enumerated. Each lane's PNG
  sits at `scenarios/<id>/screenshots/001-authenticated-home.png` — the exact directory the
  manifest's env now declares — and `find … -path '*attempts*screenshots*'` returns **0 files**.
  All three citations across both result.json files resolve run-relative to real bytes
  (274,966 and 351,930). `output_file` is still fenced at `attempts/1/result.json` and both
  exist, so the fencing that matters survived.
- `002`-equivalent PNG opened and inspected: `mstr1`'s own Favorites (37) and the navbar
  account control, so the session is genuinely authenticated rather than a cached shell.

**Suites, on the merged tree in `.claude/worktrees/scratch-lane-check`** — `npm test` there is
**16,050 vitest passed / 0 failed** (1,317 files) plus the isolation gate, 105 bats assertions
and the cleanup-stray checks: **all four gates green, the first fully clean full run in this
document's history.** The `qa-plan-gap-miner` load pair passed on this host without needing an
isolated re-run, and `runPhase0`'s `CONCURRENT_RUN_BLOCKED` passed as the gotcha predicts for a
worktree with no `.env`. Both ratchet scopes clean. Over the branch beforehand:
`skills/qa-browser-test` **4,887 passed / 0 failed**.

### Deviations

- **The first probe run BLOCKED both lanes, and the cause is a real defect rather than a probe
  artifact** — see the new Remaining item. The run dir was named `lane-probe-run`, which
  produced `qa-lane-probe-run-w1` (20 chars against a 17-char budget); both executors got
  `listen EINVAL`, both saw `list` report `status: open` anyway, and both reported `blocked`
  without ever reaching a login. Re-run under `output/lprobe` (`qa-lprobe-w1`, 12 chars) both
  lanes passed first time. **The blocked run is the measurement**, not a wasted cycle: it is
  the only time this failure has been observed end-to-end through the production request path.
- **A guard for it was written and reverted whole.** Throwing in `deriveSessionName` /
  `deriveLaneSessionName` turned **340 tests across 45 files** red — that function is a pure
  path helper and hundreds of fixtures hand it long `mkdtemp` names. Reverted rather than
  chased: it is a separate change with its own design question, and folding it in would have
  made both unreviewable. Filed with the measurement attached.
- **Two units, two lanes, two logins — and the lockout budget was never at risk.** The cap is
  ~5 CONSECUTIVE FAILED logins; four successful logins across the two probe rounds reset
  nothing and consumed nothing. The first round's two units never attempted a login at all,
  because the session never opened.
- **Orphaned browsers from the blocked round were closed BY NAME**, never `kill-all`, per
  `named-session.md` — though `close` answers "is not open" for exactly the reason the lane
  failed, so `list` still shows them. That is the half-failure's signature, not a leak this
  pass introduced.
- **A `cd` inside a `sed` call persisted into the next Bash call** and made `npx vitest run
  skills/qa-browser-test` report *"No test files found"* while echoing the filter back — which
  reads exactly like the zsh word-splitting trap in the gotchas and is a different cause. The
  giveaway is vitest's own `RUN v4.1.10 <cwd>` line naming a subdirectory. Working directory
  persists between Bash calls; `cd` in a compound command is not scoped to it.
- **No ratchet fired and the prompt snapshot is untouched.** `scenarioRunner.mjs` went 525 →
  540 against its frozen 592, with the whole explanation ABOVE `buildScenarioManifest` so its
  accepted 59-line budget is unchanged; `unitContainer.mjs` 146 → 152 against the plain 200.
  `SKILL.md` stayed at exactly 620.

## Ninth pass (with evidence)

Closes the last item. The prompt for this pass insisted on deciding **where** before writing
anything, and that was the whole difficulty — the guard itself is four lines.

- [x] **The budget is enforced at the two places a session is actually OPENED, and nowhere
      else.** `assertSessionNameFits` lives in `sessionName.mjs` beside the constant, so the
      definition and the enforcement cannot drift, and is called from
      **`buildSessionBootstrapBlock`** (the `open` rendered into every browser-driving unit
      prompt — Stage 5 object-creator, Stage 5 page-builder and Stage 6 scenario executor all
      route through it) and **`buildAuthPlan`** (every lane `ensureLanesAuthed` is about to open
      and log in). The bootstrap block already refused a name that was absent and one that was
      not shell-safe; length is the third property of the same value, and it sits with them.
- [x] **The lane guard is in the PURE planner, not in `authenticateLane`, and that is the
      difference between refusing and half-refusing.** Guarding at the CLI call would open lane
      1, discover lane 2's name is too long, and leave exactly the orphan browser this whole
      item is about. In `buildAuthPlan` the entire plan is refused before the first call.
      Measured with a recording `runCli`: **0 playwright-cli calls, 0 login attempts, 0 browsers
      opened.** It also had to go there for a second reason — `ensureLanesAuthed.mjs` is at
      exactly **200/200** lines with no baseline entry, so it has no room at all;
      `ensureLanesAuthedPlan.mjs` had 80.
- [x] **NOT in the pure derivers, confirmed rather than assumed.** `deriveSessionName`,
      `deriveLaneSessionName`, `unitSessionName` and `laneSessionNames` are path helpers whose
      results often never reach a browser. The eighth pass measured a `deriveSessionName` throw
      at 340 tests / 45 files; this pass did not re-run that experiment, it took the number and
      designed around it, which is what the filed item was for.
- [x] **Refuse, not shorten — and the argument is uniqueness, not taste.** Eleven characters
      must encode both *which feature* and *which concurrent run*. A collision-safe truncation
      needs a hash, and a 6-char hash leaves 5 readable characters in the one string a human
      reads out of `playwright-cli list`. The name is also matched byte-for-byte by the prompt
      literal, the manifest env, `run.json.pw_session_name`, the scratch-GC prefix and the
      liveness grep — `assertPromptSessionMatches` exists precisely because two of those
      disagreeing is a live bug class, and a truncation scheme would add a third way for them
      to disagree. Real feature keys are Jira keys (`qa-BCIN-8194-w1`, 15), so refusing costs
      nothing in production; the failure only appears for hand-made run dirs, which is exactly
      how the eighth pass's probe hit it.
- [x] **`MAX_SESSION_FEATURE_LENGTH` (11) is exported because 17 is not actionable.** A base
      name fitting is not enough: `qa-lane-probe-run` is exactly **17** and every one of its
      lanes is **20**. The number a caller can act on is what is left for the run dir's feature
      segment after `qa-` and the widest `-w<k>` suffix, and the error message names it.
- [x] **Neither forbidden shape was used.** `list` reporting `status: open` is not made a
      success signal anywhere, and no retry was added around a session that failed to bind —
      the socket never binds, so a retry only leaks another orphan that `list` calls healthy.

### How it was verified

Same standard as the eight contracts before it — real `qa-scenario-executor` dispatches on
prompts from the **current** `buildScenarioPrompt`, requests built through the PRODUCTION path
(`buildExecutionRequests` → `assignLanes` → `buildScenarioManifest`), then the run directory
read from disk rather than the agents' reports taken on trust. The bar had two halves and they
were measured differently; stating plainly which is which:

**Half 2 — the refusal — measured at the BUILDER, spending no unit at all.** A recording
`runCli` makes "no browser was opened" an observation rather than an assertion:

| path | result |
|---|---|
| `buildExecutionRequests` on `.../lane-probe-run` | REFUSED at build time — `buildSessionBootstrapBlock: session name 'qa-lane-probe-run-w1' is 20 chars, over the 17-char macOS budget` |
| `ensureLanesAuthed` on the same dir | REFUSED before dispatch — 0 CLI calls, 0 logins, 0 browsers |
| `buildExecutionRequests` on `.../qbtbud` | 2 requests built; `promptSession` == manifest env for both lanes |

**Half 1 — a conforming name end to end — measured with TWO real executors on TWO lanes**,
authenticated against the live Library.

- Both `status: pass`, **5/5 steps**. Lane 1 spent one login; lane 2 found its session already
  authenticated and spent none.
- Both quoted their session **verbatim** (`qa-qbtbud-w1`, `qa-qbtbud-w2`) and, asked directly,
  said they shortened, derived, guessed and invented nothing.
- **Read from disk:** every file under `scenarios/` enumerated — one PNG per lane at
  `scenarios/<id>/screenshots/001-authenticated-home.png`, **354,780** and **378,349** real
  bytes; `find … -path '*attempts*screenshots*'` returns **0**; no strays at the worktree root.
  The lane-1 PNG was opened and inspected: `mstr1`'s own Favorites (37) and the navbar account
  control, so genuinely authenticated rather than a cached shell.
- **The sockets actually BOUND**, checked the way `named-session.md` prescribes and the eighth
  pass's blocked round could not: a real command, not `list`.
  `playwright-cli -s=<lane> --raw eval '() => location.href'` returned **exit 0** and
  `/MicroStrategyLibrary/app` for both lanes.
- Sessions closed **by name**, never `kill-all`.

### Deviations

- **The first probe round produced no measurement, because the probe's own scenario fixture was
  malformed.** `renderScenarioSection` takes `{action, expected_result, blocking}` objects and
  `title`/`priority`; the fixture passed plain strings and `name`/`expected`, so every step
  rendered as the literal `Action: undefined` and the heading as `undefined (undefined)`. Both
  executors correctly refused to invent steps and reported `blocked` — **the right behavior on
  a bad input, and it cost a round.** They still bootstrapped their sessions, which is how the
  round was not a total loss. Copy the shape from a real `test_progress` unit before hand-rolling
  a scenario for a probe.
- **The fixture churn was 101 sites across 18 files, and every one was a real violation.**
  `mkdtempSync(join(tmpdir(), 'qabt-dispatch-laneconsistency-'))` names a run dir a real
  `playwright-cli` cannot open; the suite never noticed because it stubs the browser. Not
  test-harness noise — the fixtures had quietly diverged from a constraint production has.
- **The prefix budget is 5 chars INCLUDING the trailing dash, and the first rename got it
  wrong.** `mkdtemp` appends exactly 6 random chars, so a 5-letter mnemonic plus a dash is 12
  dir chars → `qa-…-w1` = 18. The first pass renamed to 5-letter mnemonics, dropped 128 failures
  to 35, and every survivor was a `-w1` name one char over. Second pass at 4 letters: green.
  **Only the lane names failed** at 5 — base names at 15 fit — which is exactly the trap that
  made the original bug survive, reproduced inside the fix.
- **The blast radius is a poor guide to placement here, and measuring it was still worth it.**
  Any orchestrator-side guard has ~this radius, because the qbt suite genuinely drives the
  orchestrator with long run-dir names; the alternative is the executor's shell, which the
  prompt for this pass ruled out. So the 128 was a cost to pay, not a signal to move the guard.
  What it did decide is that the guard could NOT go one level lower (`unitSessionName`,
  `laneSessionNames`) for free — the radius there is the same or worse for no extra coverage.
- **No ratchet fired and no baseline moved.** `sessionName.mjs` 119 → 145, `sessionBootstrap.mjs`
  179 → 188, `ensureLanesAuthedPlan.mjs` 80 → 92, all against the plain 200.
  `ensureLanesAuthed.mjs` untouched at its exact 200. `SKILL.md` untouched at exactly 620 —
  nothing was added there, deliberately: the guard's own message is the actionable text, and
  duplicating an enforced gate in prose adds a second place to be wrong (the sixth pass's
  reasoning, applied again).
- **The closing sweep found a residual and it is FILED, not swept under the result.** Three
  builders — `buildEditorOpenCommands`, `buildSaveAsProbeCommands` (lanePreflight.mjs) and
  `buildSessionPreflightBlock` (sessionBootstrap.mjs) — have no production code caller, but
  SKILL.md tells the ORCHESTRATOR to run their output by hand at Stage 5.5 and before Stage 6.
  The guard cannot reach a human pasting a command, and Stage 5.5 runs *before*
  `ensure-lanes-authed`. So "every code path that opens a session is guarded" is true and is
  NOT the same claim as "no over-budget session can be opened". See Remaining.
- **The theme's own question was turned on the rest of the repo, and it does not repeat.** Every
  other exported limit in `skills/` and `lib/` — 22 of them, `HARD_*_CEILING_BYTES`,
  `MAX_UNITS_PER_SHARD`, `TOTAL_MAX_BYTES`, `INVARIANT_ASSERTION_CAP` and the rest — was checked
  by grepping its call sites, and every one is enforced at one. `MAX_SESSION_NAME_LENGTH` was
  the only declared-and-unexecuted constant in the tree. Worth knowing so the next pass does not
  re-run that sweep expecting a harvest.

## Tenth pass (with evidence)

Closes the ninth pass's filed residual. **The item framed the three builders as one cluster with
one answer; they are not, and saying so is the result.** Two were retired, one was guarded, and
the deciding question was not "is this reachable by a guard?" but **"does anything else already
do this, in code, behind the guard?"**

- [x] **`buildEditorOpenCommands` / `buildSaveAsProbeCommands` are RETIRED, not guarded.**
      Confirmed first, as the item asked: repo-wide grep found no production caller — only their
      own tests, historical `docs/` plans, one CHANGELOG line and SKILL.md's prose. The reason
      to delete rather than guard is that **`ensureLanesAuthed` already opens those exact lane
      sessions in code**: `authenticateLane` runs `list` / `open` / `goto` per lane, and its
      names come from `buildAuthPlan` → `laneTargetSession` → `assertSessionNameFits`, which
      refuses the WHOLE plan before the first CLI call (its own comment explains why: otherwise
      a 4-lane run opens lane 1, discovers lane 2 is too long, and leaves an orphan). So Stage
      5.5 was a second way to open the same browsers, one step ahead of the guard — guarding it
      would have meant a second place to remember the budget for no coverage. Deleting it makes
      lane auth the first and only thing that opens a lane, which puts every lane open behind
      `assertSessionNameFits` **by construction rather than by discipline**. Exactly Task 9's
      disposition of `buildLaneAuthBlock` / `buildEnsureLanesAuthedBlock`, from this same module.
- [x] **`buildSessionPreflightBlock` is GUARDED, because it is not redundant — it is unwired.**
      It is the one of the three that does something nothing else does: it asserts the authoring
      canvas on the dashboard `/edit` URL. Retiring it would have deleted behaviour with no
      replacement, so "no caller ⇒ retire" would have been the wrong inference here. It took no
      `sessionName` at all — it interpolated `$QA_BROWSER_PW_SESSION`, which is what made it
      **unbudgetable**: there was no value for `assertSessionNameFits` to check even in
      principle. It is now a required parameter rendered as a literal, sourced from
      `run.json.pw_session_name`. **Measured:** the builder refuses `qa-lane-probe-run-w1` —
      the exact 20-char name whose orphaned browsers `playwright-cli list` on this host STILL
      reports as `status: open`, two passes later — and refuses it before the block is built, so
      there is no browser to orphan. Absent and non-shell-safe names refuse too.
- [x] **One gate, three checks, still ONE definition of the budget.** `requireSessionName(name,
      where)` in `sessionName.mjs` does present / shell-safe / fits and delegates length to
      `assertSessionNameFits` — a second CALLER, never a second copy, which the prompt for this
      pass forbade. `buildSessionBootstrapBlock` routes through it too, and that is what bought
      the room to add the preflight's guard without a baseline bump.
- [x] **A defect found only by RUNNING the block: every login fill was unscoped.** The Library
      login page serves **three** forms at once. Measured live on `tec-l-1183620`:
      `input[name=username], input[name=login]` matches **3** nodes and `input[type=password]`
      matches **5**; scoped to `#loginForm` each matches **1**. The fill landed on a HIDDEN form
      and the submit did nothing, so the block ran to completion, printed `[PREFLIGHT FAIL] …
      the URL may be wrong, or login failed`, and left the session on `/auth/ui/loginPage` —
      indistinguishable from a bad password, which is precisely how a selector bug burns the
      ~5-attempt lockout budget. `ensureLanesAuthed.mjs` learned this in the BCIN-8194 pilot and
      scoped its three selectors; **the knowledge was never ported back to the other place in
      this skill where a login is typed.** Before/after on the live host: `/auth/ui/loginPage`
      → `/MicroStrategyLibrary/app`.

### How it was verified

The item's own instruction was that a retirement carries a different bar than a guard, and the
outcome was BOTH, so both bars were met rather than one substituted for the other.

**For the retirements — static, because a browser probe would measure nothing.** Repo-wide grep
shows no production caller (only the retirement notes, the tests asserting retirement, and
historical docs); `lanePreflight.test.mjs` now asserts both exports are `undefined`, mirroring
`unitContainer.test.mjs`'s guard for `attemptScreenshotsDir`; and SKILL.md is CORRECTED rather
than left claiming a step that no longer happens — the Stage-5.5 bullet is gone, the Parallel
Dispatch list renumbered 1–5, and `skillMdContent.test.mjs` pins that the prose never
reintroduces either builder.

**For the guard — a real `qa-scenario-executor` on a prompt from the current
`buildScenarioPrompt`, run directory read from disk.** Authenticated against the live Library.
`status: pass` 5/5, ONE login attempt, 3 `verification[]` entries across `dom_probe` ×2 and
`screenshot`. Read from disk rather than taken on trust: the cited PNG is a real
`1400x900` 277,629-byte file at its run-relative path, opened and inspected (it shows `mstr1`'s
own 37-item Favorites grid), and **no strays at the worktree root**. `playwright-cli list` during
the run showed the session as `qa-PFPROBE` — the literal the builder rendered.

**Then the changed block itself, run the way SKILL.md says the orchestrator runs it** — because
the executor exercises `buildSessionBootstrapBlock`, not the preflight, and the preflight is
what this pass changed. Both branches:

- **Reuse.** Against the already-open session, traced: the `open` line **never executed**, the
  literal-name liveness grep matched the real row, `LOGIN_DETECTED=false`, so **no second login
  was spent**. Canvas check then failed `exit 2` — correct, and unchanged: the probe pointed
  `dashboardUrl` at the app URL, not a dashboard `/edit` URL.
- **Open.** Against a session that did not exist, `playwright-cli -s=qa-PFPRE3 open` fired with
  the literal, the login branch ran once, and `location.href` afterwards was
  `/MicroStrategyLibrary/app`. The same block before the selector fix left it on
  `/auth/ui/loginPage`, which is the before/after above.

Suites on the merged tree, run in `.claude/worktrees/scratch-prose-budget`: `npm test` there is
**16,087 vitest passed / 0 failed** (1,318 files) plus the isolation gate, 105 bats assertions
and 13 cleanup-stray checks — **all four gates green, exit 0**, the third fully clean full run
in this document's history and the first achieved while an UNRELATED full suite was running
concurrently in another checkout (`qa-skills-eks-inbox`, seen in `ps` and deliberately not
killed). That makes the load-sensitivity gotchas below look softer than they are: this host can
take a competing sweep and still come back clean, so a failure under load is worth re-running
alone before believing it, but is not automatically load. Scoped numbers from the branch:
`skills/qa-browser-test` + `test-support` **5,286 passed / 0 failed** (339 files, both ratchet
scopes included), `lib` + `test-support` **3,161 passed / 0 failed**.

### Deviations

- **The item's premise held, but its "same cluster" framing did not, and that was the whole
  decision.** It offered three shapes (code caller / guard the inputs / retire) as if one would
  apply to all three builders. Asking "does something else already do this in code, behind the
  guard?" splits them cleanly: yes for the two lane builders (`ensureLanesAuthed`), no for the
  preflight (nothing else asserts the canvas). A uniform answer would have been wrong either
  way — retiring all three deletes the canvas assertion; guarding all three keeps a redundant
  hand-open permanently in front of the guard.
- **"Give them a real code caller" was considered and rejected for all three.** For the lane
  builders it would have meant wiring a second opener in front of `ensureLanesAuthed`, which is
  the defect. For the preflight it would have meant deciding where a canvas assertion belongs in
  the pipeline — real work, but a different item, and one that cannot be settled while
  `run.preflight` has no writer (see Remaining).
- **The `set -x` disclosure trap, learned the hard way and now documented in the module.**
  Tracing the preflight to prove which branch ran printed `fill '#loginForm input[type=password]'
  <the real password>` into the session transcript: `--raw` stops the CLI ECHOING the value, but
  `set -x` echoes the ARGV before the process ever starts, so the block's own "`--raw` is what
  keeps the value out of your own Bash transcript" note is true of the CLI and false of the
  caller. The second, corrected run used no `set -x`. **Never trace a block that fills a
  password.** The operator was told; rotating `QA_LIBRARY_DEFAULT_PASS` is their call.
- **A number-keyed test slice went SILENTLY EMPTY when the list renumbered.**
  `skillMdContent.test.mjs` sliced the parallel-dispatch section between `'3. **Book the
  attempt'` and `'4. **'`; retiring Stage 5.5 shifted every number by one, and the slice became
  `''`. That direction fails loudly (`''.match` misses), but the mirror-image case — a slice that
  widens instead of emptying — passes while asserting nothing. Both slices are re-anchored on the
  steps' own prose so the next renumber cannot hollow them out.
- **The module ratchet fired, not the function one, and the fix was a split rather than a trim.**
  `buildSessionPreflightBlock` stayed under its frozen 74 (73 lines), but the rationale for the
  new parameter and the selector measurement pushed `sessionBootstrap.mjs` to **209 of 200** —
  comment lines count, exactly as the gotchas say. `buildSessionPreflightBlock` +
  `DEFAULT_CANVAS_SELECTOR` moved to `browser-session/sessionPreflight.mjs`, which is an honest
  boundary rather than a size dodge: the two blocks have **different runners** (orchestrator vs
  dispatched subagent), which is exactly why one may name credential env vars and the other must
  not. `sessionBootstrap.mjs` 209 → 86. The baseline entry moved with the function **at 73, one
  line UNDER its frozen 74 — a move, not a bump**; `assignments.json` gained the new module.
- **`BROWSER_UNIT_REQUIRED_ENV` stayed in `sessionBootstrap.mjs` and its header comment was
  corrected.** It said "This module emits the `${VAR:?}` guards … so it owns the list", which the
  split made false — the preflight next door emits them now. Left in place (every browser-driving
  prompt path already imports that module) with the comment naming where the guards actually are
  and which test keeps the two in step.
- **`sessionGuardLaneCollision.test.mjs` was seeding `QA_BROWSER_PW_SESSION="qa-BCIN-8194"` into
  the shell it tests.** Harmless while the preflight interpolated the var; now dead, and worse
  than dead — it would keep the test green if the var ever came back. Removed, leaving `set -u`
  to abort on any reintroduced variable.
- **`lib/env.mjs`'s `loadDotenv` really does miss this worktree's `.env`.** Measured while
  building the probe: it returned no `QA_LIBRARY_*` keys at all here. The gotcha below is
  correct, and note the asymmetry — the prompt's own `credentialsSource` resolver DOES find the
  file and names it correctly. Two lookup orders, and only one of them works from a worktree.

## Gotchas & landmines

- **Eleventh pass, two that cost real time.**
  - *A retirement's proof is a corpus diff, not a browser.* Rebuilding every scenario prompt of a
    real run through `derivePhase2PromptOpts` -> `buildScenarioPrompt` before and after, and
    diffing, proves in seconds what a live dispatch cannot prove at all: that the change is a
    byte-for-byte no-op on everything the repo has ever produced. Recipe: parse the run's
    `test_progress.md` with `parseTestProgress` (it returns `{ scenarios, status_summary }`, NOT
    an array — destructure or you get "scenarios is not iterable"), feed the run's own
    `invariants.json`, `context/environment.json` and `run.json`, and write one file per scenario.
  - *`grep -rn --include="*.mjs"` dies in zsh* with "no matches found" before grep ever runs —
    the glob is expanded by the shell. Quote it: `--include="*.mjs"`. Distinct from the
    word-splitting trap below, same first impression.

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
- **NEVER `set -x` a block that fills a password.** `--raw` keeps the value out of the CLI's own
  stdout; it does nothing about `set -x`, which echoes the ARGV before the process starts. The
  tenth pass printed a live credential into its own transcript this way while trying to prove
  which branch of the preflight ran. If you need to know which branch ran, read `location.href`
  afterwards, or trace only the lines above the login. A redaction `sed` on the output is not a
  fix and did not work: `set -x` re-quotes with single quotes, so a pattern written for the
  block's double-quoted source misses.
- **Two `.env` lookup orders coexist, and only one works from a worktree.** `lib/env.mjs`'s
  `loadDotenv` resolves against the MAIN checkout only — measured from this worktree it returns
  no `QA_LIBRARY_*` keys at all, so anything built on it silently gets blank URL/user fields
  (which render as empty lines in a prompt, not as an error). `credentialsSource.mjs`, which the
  unit prompt uses, DOES walk worktree → main → `~/.qa-skills` and names the right file. When a
  generated prompt comes out with empty `- URL:` / `- User:` lines, this is why.
- **A test slice keyed on a NUMBERED list item goes silently empty when the list renumbers.**
  `skillMdContent.test.mjs` sliced between `'3. **Book the attempt'` and `'4. **'`; retiring one
  step shifted everything and the slice became `''`. Empty fails loudly; the mirror case — a
  slice that widens past its intended end — passes while asserting nothing at all. Anchor
  document slices on the section's own prose, never on its number.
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
- **`runPhase0`'s `CONCURRENT_RUN_BLOCKED` test fails IN THIS WORKTREE and passes everywhere
  else, and the cause is the operator-supplied `.env` at the worktree root.** It is neither a
  code defect nor load — the fourth pass guessed "machine-state dependency", the fifth
  concluded "load-sensitive like the rest, measured PASSING on a quiet host", and **both were
  wrong about the mechanism**; the fifth pass measured it on a scratch worktree, which is
  precisely the condition that hides it. Attribution, measured on ONE host at ONE commit:
  the test fails in this worktree, passes at the identical commit in a scratch worktree, and
  **passes in this worktree the moment `.env` is moved aside** (restored immediately; checksum
  re-verified). Mechanism: `runtimeSetup/sourceCommandRegistry.mjs` spawns `/bin/bash` into the
  jira-cli script, which sources `jira-env.sh`, whose lookup prefers the **worktree-root
  `.env`** — and this worktree's holds only `QA_*` keys, no `JIRA_API_TOKEN`. So phase 0's
  jira runtime setup legitimately fails: `PHASE_0_BLOCKED: Runtime setup for jira must have
  pass status`. The Node path is fine and is NOT the culprit — `lib/env.mjs`'s `loadDotenv()`
  reaches the main checkout's 33-key file and does find the token. **Any worktree given a
  partial `.env` will fail this test**, so do not spend a cycle attributing it to your branch;
  and do not "fix" it by deleting the operator's credentials.
- **THE SHELL IS ZSH, SO `npx vitest run $SCOPES` PASSES ONE ARGUMENT, NOT MANY.** zsh does not
  word-split unquoted parameter expansions (bash does). Building the batch list as
  `OTHER=$(ls -d skills/*/ | grep -v …)` and running `npx vitest run $OTHER` hands vitest a
  SINGLE filter — the whole space-joined string — which matches nothing:
  `No test files found, exiting with code 1`, with every scope echoed back under `filter:` as
  if they had been passed separately. That readout is what makes it convincing.
  **This cost this pass three wrong diagnoses** — "too many positional filters" (chased through
  34, 17 and 12), then "a `while read` loop is stealing vitest's stdin" — because the same 12
  scopes typed literally on the command line ran 59 files green while the identical 12 in a
  variable ran none. Use an array: `scopes=(${(f)"$(…)"})` then `npx vitest run "${scopes[@]}"`,
  or `${=var}` to force splitting. Sanity check: `set -- ${=chunk}; echo $#` should print the
  scope count, not 1.
  Corollary that applies whatever the cause: the run exits 1, so it is not a false green — but a
  summary-line grep over the log shows nothing at all, which reads exactly like "still running".
  **Always confirm a batch printed a `Test Files` line**, rather than inferring success from the
  absence of `FAIL`. Every "N passed" figure quoted in this document was read off such a line.
- **The repo has TWO `.env` lookup orders and they disagree about worktrees.**
  `lib/env.mjs`'s `loadDotenv()` resolves a relative `.env` against the **main** worktree root
  (issue #366 — one shared file for every worktree), then `~/.qa-skills`. It never looks at the
  worktree's own root. `skills/jira-cli/scripts/lib/jira-env.sh` does the opposite: local root
  first, main checkout second. Neither is wrong, but they answer different questions, so a
  credential that lives in a worktree-local `.env` is INVISIBLE to `loadDotenv`. Measured on
  this machine: the main checkout's `.env` has 33 keys and none of them is `QA_LIBRARY_*`.
  `credentialsSource.mjs` follows the jira-env order and additionally requires the file to
  DEFINE the names, so "found a `.env`" is never mistaken for "found the credentials".
- **`playwright-cli --config` defaults to `.playwright/cli.config.json`** (note: `.playwright/`,
  NOT the `.playwright-cli/` log directory). One gitignored file at the worktree root with
  `launchOptions.channel: "chrome"` + `contextOptions.ignoreHTTPSErrors: true` makes a bare
  `open` work against the self-signed labs certs, so no prompt needs a `--config` flag. Config
  applies at OPEN only — an already-open session must be closed and reopened, not reconfigured.
- **`playwright-cli fill` prints the filled value in its own `Ran Playwright code` block —
  and `--submit` has nothing to do with it.** This entry used to blame `--submit` and point at
  a bare `fill` as the safe fallback. Measured against the binary: **the bare `fill` echoes
  identically**. Pass **`--raw`** on every password fill; it suppresses the echo and changes
  nothing else (verified: the value still lands and the form still submits).
- **`playwright-cli snapshot` renders a filled password field's VALUE, and `--raw` does not
  cover that one.** The a11y snapshot prints every textbox's value including `type=password`
  (`- textbox "pass" [ref=e4]: <the real password>`), inline or into
  `.playwright-cli/<page>.yml`; scoping to the form element does not help. **Never snapshot
  while a password field is filled** — snapshot before filling, and clear or re-navigate before
  snapshotting to debug a failed submit.
- **`playwright-cli key` is NOT a command — the verb is `press`.** `key "Enter"` exits 1 with
  `Unknown command: key`. It sat in the preflight block's submit fallback and in a live
  `ensureLanesAuthed` call, so that fallback had never once submitted a login; two tests were
  pinning the broken string, one of them green. `interaction-skills/waits.md` had recorded this
  trap on an earlier run — check that file before assuming a verb exists.
- **`cmd | tail -n; echo $?` reports TAIL's exit status, not the command's.** This produced a
  wrong reading of the above before it was redone with a redirect. Use `cmd >file 2>&1; echo $?`
  whenever the exit code is the thing being measured.
- **`capture-finding` drops a finding for reasons a unit cannot predict, and every taught
  invocation must ASSERT that it stored.** `grep -q '"stored":true' <out>` after a REDIRECT,
  never a pipe — `cmd | tail` reports tail's status, which is how a capture that stored nothing
  reads as success. `RUN_NOT_ACTIVE` is the loudest member of the family, not the only one: a
  payload missing a schema key, an unreadable `--from-file`, malformed JSON and a disk error all
  drop the finding too, and all of them happen on a perfectly healthy run. The shared recipe is
  `browser-session/captureFindingCommand.mjs`; use it rather than writing a fourth copy.
- **Nothing but Stage 1 may begin a strategy-test run, and `capture-finding` must never
  self-begin.** `initStage.mjs:41` opens it and five stage boundaries re-assert `status ==
  active` before any unit prompt is built, so a second opener is never needed — and it is worse
  than redundant: `RUN_NOT_ACTIVE` treated as "nothing to do" is exactly how BCIN-8194 recorded
  nothing for days, so making it self-heal replaces a visible failure with a fresh empty store
  that `knowledge_save` never finalizes. If a unit hits it, the binding is stale and the repair
  is `bin/strategy-test-run rebind`.
- **`skills/ocu-sanity-test` prints `[OIDC] Complete the login in the browser window … up to
  300s` from a MOCKED handler.** It reads exactly like a suite blocked on a real browser login
  and it is not — the scope passes 153/153 in ~32s alone. Seen while a 34-scope batch hit a
  10-minute wall on a loaded host; split the batch instead of chasing the message.
- **A session name over 17 chars registers in `playwright-cli list` as `status: open` and never
  binds its socket.** Fifth member of the exit-0/reads-as-success family. **Now ENFORCED** (ninth
  pass): `assertSessionNameFits` throws from `buildSessionBootstrapBlock` and `buildAuthPlan`,
  the two places a session is opened, so an over-budget run dir fails at prompt-build / lane-plan
  time instead of half-failing in a unit's shell. Budget: `qa-` + feature + `-w<k>` ≤ 17, i.e.
  **feature ≤ 11** (`MAX_SESSION_FEATURE_LENGTH`). The derivers still do NOT check, by design.
  `list` saying `open` is still not proof of anything — a real command is.
- **A `mkdtemp` prefix in a qbt test is capped at 5 chars INCLUDING its trailing dash.** mkdtemp
  appends exactly 6 random chars, and `qa-` + dir + `-w1` ≤ 17 leaves 11 for the dir. A 5-LETTER
  mnemonic (6 with the dash) fails on lane names only — base names still fit — which reads as a
  flaky subset and is really an off-by-one. 101 fixtures across 18 files were renamed for this;
  a new pipeline test with a descriptive prefix will fail the same way, loudly, at prompt build.
- **An exported constant is not a rule until something calls it.** `MAX_SESSION_NAME_LENGTH` had
  a doc section, a comment deriving the socket arithmetic, and a green test — and enforced
  nothing for two passes, because the test asserted a fixture that happened to fit. When you meet
  an exported limit, grep for its call sites before believing it does anything.
- **A `cd` inside one Bash call persists into the NEXT one.** After a `cd skills/…/test/x && sed …`,
  `npx vitest run skills/qa-browser-test` printed *"No test files found"* and echoed the filter
  back — indistinguishable from the zsh word-splitting trap below, and a different cause. Read
  vitest's own `RUN v4.1.10 <cwd>` line: it names the directory it actually started in.
- **A stale vitest SNAPSHOT can sit red on `main` unnoticed** — PR #532 changed the prompt and
  never regenerated `scenarioRunnerV2.test.mjs.snap`. Before assuming a failure is yours, stash
  and run the test on a clean HEAD.

## Next command to run

In a fresh worktree, link `node_modules` and write the gitignored playwright config first —
neither is there, and without the second every browser probe dies on the self-signed cert:

```bash
ln -s /Users/xuyin/Documents/Repository/qa-skills/node_modules node_modules
```

**The sixth pass's env-var sweep as printed here proves nothing — the seventh pass measured
it.** `| grep -v test` strips every line whose PATH contains `test`, and every path under
`skills/qa-browser-**test**/` does, so the command returns nothing on any tree whatsoever.
The claim it was quoted for still holds, but only when checked without that filter:

```bash
grep -rn '\$QA_[A-Z_]*' skills/qa-browser-test/scripts/lib --include='*.mjs'
```

That returns real hits, and each was inspected: they are comments recording the fixed defects,
one prompt line naming the `$QA_<ROLE>_<SLOT>_PASS` FAMILY beside its load recipe
(`browserEnvBlocks.mjs`), and `sessionBootstrap.mjs`'s `buildSessionPreflightBlock`, which the
sixth pass documented as deliberate — the ORCHESTRATOR runs it and it has no production call
site. No generated unit prompt names an env var. **Apply the same correction to any
`| grep -v test` in this document before quoting its result.**

**Nothing in this document is open.** The session-name budget — the last item — is enforced as
of the ninth pass. The state to preserve is that the refusal happens at the BUILDER, so it is
checkable without opening a browser or spending a unit:

```bash
node -e "const {buildSessionBootstrapBlock}=await import('./skills/qa-browser-test/scripts/lib/browser-session/sessionBootstrap.mjs'); try{buildSessionBootstrapBlock({sessionName:'qa-lane-probe-run-w1'});console.log('NOT ENFORCED')}catch(e){console.log('refused:',e.message.split('.')[0])}"
```

It must print `refused: buildSessionBootstrapBlock: session name 'qa-lane-probe-run-w1' is 20
chars, over the 17-char macOS budget`. The derivers deliberately still do NOT check —
`deriveLaneSessionName('/x/lane-probe-run', 1)` returning a 20-char name is correct behavior
now, not the bug; the bug was that nothing downstream refused it.

**The capture-finding contract is now asserted at the unit and that is the state to preserve.**
The check that means something is over a RENDERED prompt, not over source — a source grep finds
the one definition site and tells you nothing about how many blocks call it:

```bash
node -e "process.stdout.write(String((await import('./skills/qa-browser-test/scripts/lib/scenario-execution/scenarioRunner.mjs')).buildScenarioPrompt({id:'x',steps:[]},{url:'u',user:'m'},'',true,'/r',{strategyTestRunDir:'/st',sessionName:'qa-x',credentials:{path:'/f/.env',defines:true}}).split(String.raw\`grep -q '\"stored\":true'\`).length-1))"
```

It must print `3` — the Preflight preamble, `findingsCaptureBlock` and `staleCorrectionBlock` —
and `scenarioRunnerV2.test.mjs` pins exactly that, plus the obligation paragraph appearing once.

The dashboard is unchanged by this pass. If you need it, check nothing already owns the port
before believing what the page shows (`ps aux | grep '[r]un-dashboard'`), then start on a port
nothing has ever used: `node tools/run-dashboard/server.mjs --port 4331`.

## Twelfth pass (with evidence)

Closes the last open item — `run.capture`. **One item remains open, and it is a CREDENTIAL,
not code:** see "Remaining after the twelfth pass" at the end of this section.

- [x] **`run.capture` has a writer, and on this host it turns C3 ON.**
      `captureProbe.mjs` runs `playwright-cli --version` and `--help`, detects the DevTools
      `console`/`network` verbs, calls the already-built `decideCaptureCapability`, and persists
      the decision to `run.json` at execution-stage start. Measured against the real binary:
      `{"c3Enabled":true,"cliVersion":"0.1.8","channels":{"console":true,"network":true},
      "reason":null}`. This is a **real behaviour change in every future run** — the C3
      error-channel block now reaches every dispatched scenario prompt, where it reached zero
      before.
      **Two entry points, not one.** `prep-batch` selects its own batch and never passes through
      `runExecution`, so wiring only the stage would have left a batch-driven run building every
      prompt with C3 off — the same half-fed channel, relocated. `ensureRunCapture` is called
      from both and is idempotent on `run.capture`'s presence, so whichever runs first probes and
      a resumed run reuses the decision its earlier prompts were built against. `probed_at` is
      the tell a resume did not re-decide, and a test asserts it.
      **A probe failure is RECORDED, never thrown.** A missing or broken CLI degrades the run to
      exactly today's behaviour (C3 off) and states the cause in `run.capture.reason`, rather
      than taking down a stage over a capability question.
      **`--version` parsing is the trap, and it is guarded.** `decideCaptureCapability` tests
      `!cliVersion` — a truthiness test, not a minimum — so ANY truthy string enables C3. A
      shell's "command not found" banner is truthy. `parseCliVersion` therefore returns `null`
      rather than the raw text when there is no version in it, and a test pins that.
      **Verb detection is anchored, not a substring test.** The Network section lists
      `network-state-set` and `route-list`; a bare `includes('network')` reports the capture verb
      present on a CLI that only offers request mocking. The regex requires the verb as a whole
      word at the start of an indented help line, and a fixture of the real 0.1.8 help pins both
      directions.

- [x] **THE DECISION THE ITEM ASKED FOR: C2 is split off `c3Enabled`, and it had to come first.**
      `renderProbeSections` emitted `renderC3ReadLoopBlock()` AND `renderC2ProbesBlock()` off the
      one flag, so feeding the capture channel as it stood would have switched on browser-driving
      probes across every scenario as a side effect of a `--version` result.
      **Why they are different questions, stated once so it does not have to be re-derived:**
      `c3Enabled` asks what the TOOL can observe — read-only, report-only, never STOP — so a
      capability probe is exactly the right feeder and enabling it everywhere is additive.
      `c2Enabled` asks whether the executor should DRIVE undo/redo, a residual sweep of the
      source, and a config-dialog open+SAVE, inside the scenario's own budget and against real
      product state. A `playwright-cli --version` result is not evidence for that. The coupling
      was also wrong in the other direction: on a CLI missing a DevTools verb, C2 would have been
      suppressed for a channel it never uses.
      **C2 is NOT enabled here, and it is not left dark either.** It gets an explicit recorded
      decision — `run.probes = {c2Enabled:false, reason}` — written by the same step, so it is
      an off switch with a stated rationale rather than the wired-never-fed defect this channel
      just came out of. An operator can opt a run in by setting `probes.c2Enabled` in its
      `run.json`; the writer never overrides that, and a test pins the opt-in path. Turning C2 on
      for real is a distinct behaviour change that needs its own live verification.
      **Neither probe may be RETIRED — measured, not assumed.** The tenth pass's rule cuts both
      ways here: across the dispatched scenario prompts on this host, the C2 probes' job is done
      by nothing else either — **residual sweep 0 of 115, config dialog 0 of 115**, undo/redo in
      only 6. Deleting C2 would delete real coverage, exactly as deleting C3 would.
      **Byte-stability:** two independently rendered sections concatenate to exactly the old
      single-flag layout when both are on, so the split costs no snapshot churn on that path.

- [x] **The second-reader question was RE-CONFIRMED before designing, and it survived — but
      the measurement is not "0 hits".** A broad sweep for console/network reads over the 119
      dispatched prompts returns **5** files, and every one is a false positive on inspection:
      four are a QA plan's own step text (*"…in design mode with network inspection enabled"*),
      which names no way to read a channel and no way to report what it sees, and the fifth is
      the `final_report` prompt quoting an executor's own prose back at it. **Nothing in the
      pipeline instructs an error-channel read.** The disposition (feed, do not retire) holds.
      Worth noting the four plan-authored hits *strengthen* it: the plan asks for network
      inspection and the pipeline never told the executor how.

### How it was verified

**The live bar was attempted properly and is PARTLY met. Read this before quoting it.**

Disk-level, through the production path — `run.json` and the dispatched manifests read FROM
DISK in four real run directories, not taken from any agent's report:

- `run.capture` = `c3Enabled:true` with the real `0.1.8` version and both channels, in **4 of 4**
  run dirs. `run.probes.c2Enabled` = `false` with its reason in all four.
- The **C3 block is present in 4 of 4** dispatched scenario prompts; the **C2 block in 0 of 4**.
- **Four real `qa-scenario-executor`s** were dispatched against the live host with prompts from
  the current `buildScenarioPrompt`, forwarded verbatim, each booked with
  `mark-scenario-dispatched` first.

**What the executors actually did with it — the part a corpus diff cannot show.** All four read
the console/network channels and reported channel state in `verification[]`/`observations[]`.
The instruction changed behaviour, not just prompt bytes. The strongest single data point: the
404 probe's executor recorded *"Console logged 'Failed to load resource: the server responded
with a status of 404 () @ .../static/c3probe-missing-2026.js'"* in its result — a real
`status>=400` network entry, surfaced by the C3 loop.

**What is NOT proven, stated plainly:** no executor emitted a console/network **defect
candidate**, because none of the surfaces reachable in this session had an unexpected error to
find. Three of the four ran clean (the login page and the SPA's catch-all both produce no error
channel traffic worth reporting), and the fourth's 404 was *requested by its own scenario*, so
the executor correctly declined to call it a defect. The known console errors on this build —
the MIME-type script-bundle errors and the 404 lazy-chunk fetches the BCED-4819 report
documents — live **behind the login**, and the login is blocked (below).

**A method note worth keeping: the SPA does not 404 its own routes.** A missing *page* path
under `/MicroStrategyLibrary/` answers **303** and redirects to the login page; only a missing
*static asset* (`/static/…`, `/javascript/…`) gives a real **404**, and `/api/…` gives **401**.
Two dispatches were spent discovering that. Probe with `curl -k -o /dev/null -w '%{http_code}'`
before spending an executor on a negative-path scenario.

### Deviations

- **The credential in this worktree's `.env` is REJECTED by the live host, and that is the one
  thing blocking the last inch of the bar.** The first dispatch got a hard
  *"Authentication Error — Incorrect username and/or password"* modal for `mstr1`, confirmed by
  screenshot. **One failed login is now spent** against the ~5-consecutive-failure lockout, and
  nothing was retried — not by the executor (its cap held) and not by hand. The `.env` file is
  present and well-formed (all four keys, no quoting, no trailing whitespace), so this is a
  stale or wrong VALUE, not a loading problem. **Do not retry it. Do not vary it. Get a fresh
  one from the operator first.**
- **Both ratchet scopes fired and were paid for, not rebaselined.** `runExecution` went to 52
  against a limit of 50, and `prepBatch.mjs` to 227 against its accepted 222. There is **no
  growth path** — `--update` only PRUNES and refuses outright while the tree has a regression —
  so: `runExecution`'s explanation moved ABOVE the function (which the function count excludes
  but the module count does not), and prep-batch's call was inlined at its single use site with
  a three-line comment folded into two, paying for the one line the new import costs. Final:
  `prepBatch.mjs` back to **exactly 222**, both scopes clean.
- **The guards were re-broken before being believed**, per the eleventh pass's method note. With
  `c2Enabled` re-coupled to `capture?.c3Enabled` and the C2 section re-ORed onto `c3Enabled`,
  **3 guards go red** (both `phase2Wiring` split assertions and the prompt-level one); restoring
  turns them green. A guard written against a defect you have already fixed asserts nothing.
- **The #374 spawn-timeout-budget guard caught a real defect in this pass's own tests**, and it
  is the reason to run `npm test` rather than a scoped batch. 30s spawn timeouts DOUBLE under
  `spawnResilient`'s retry to 60s, against a 35s default per-test budget — the tests could not
  survive their own worst case and would have failed under load regardless of correctness.
  Fixed to 15s with explicit `ONE_SPAWN_MS`/`TWO_SPAWN_MS` budgets.
- **A scratch worktree sharing the branch goes STALE without saying so.** `scratch-capture-feed`
  was created on `claude/session-pin-literal`, the same branch the main worktree commits to. When
  the branch ref moved, the scratch worktree's HEAD followed but its FILES did not — so `git
  merge --ff-only` said *"Already up to date"*, `git log` showed the right commit, and the suite
  ran the OLD file, reproducing a failure that was already fixed. The tell is `git status` in the
  scratch worktree showing the file as staged-modified against HEAD. `git checkout HEAD -- <file>`
  syncs it. Check `git status` there before believing a scratch-worktree failure.
- **`lib/eval-harness/tests/runBatch.test.mjs > concurrency > 1 — faster than serial` failed in
  the first full run and passed alone and in the second full run.** It is a wall-clock
  "parallel beats serial" assertion — precisely the load-dependent class this document already
  documents. Not caused by this pass; re-run alone before believing it.
- **Neither executor wrote `result.json`.** That is NOT a defect of this change: the
  orchestrator's per-unit commit step is what persists a result, and these probe dispatches
  deliberately stopped after the executor returned. Noted so the next pass does not read the
  empty `scenarios/<id>/` as an executor contract failure.
- **`playwright-cli list` orphans, unchanged.** The four sessions this pass opened
  (`qa-C3LIVE`…`qa-C3LIVE4`) closed cleanly. The two pre-existing `qa-lane-probe-run-w1/w2`
  orphans still report `status: open` and were left alone, as evidence.
- **SKILL.md was NOT touched** — it mentions neither C3 nor the capture channel, so its 619/620
  cap and its citation guard were never in play.
- **`main` had moved by exactly one commit** (the merge of this branch's own eleventh-pass PR
  #572), so the merge was a content no-op. Full verification still ran on the merged tree in
  `.claude/worktrees/scratch-capture-feed`: **16,187 vitest passed / 0 failed** (1,330 files),
  plus the isolation gate, bats and cleanup-strays — **all four gates green** — and both ratchet
  scopes clean there.

### Remaining after the twelfth pass

- [ ] **Close the last inch of the C3 live bar — needs a WORKING credential, not code.**
      Everything code-side is done and verified; what is missing is one authenticated dispatch
      in which an executor records a console/network **defect candidate** it did not ask for.
      The recipe is exact and cheap once the credential works:
      1. Get a fresh `QA_LIBRARY_DEFAULT_PASS` for `mstr1` on `tec-l-1183620` from the operator
         and put it in this worktree's gitignored `.env`. **Remember one failed login is already
         spent** against the ~5-consecutive-failure cap — verify the new value with a SINGLE
         attempt and stop if it fails.
      2. Build a run dir whose basename is <= 11 chars (the session-name budget), point a
         scenario at the authenticated Library home, and run
         `QA_BROWSER_LANES=1 RUN_ID=<key> node skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs execution <runDir>`.
      3. Dispatch the manifest's `task` verbatim to a real `qa-scenario-executor` and read
         `run.json` + the result FROM DISK.
      The authenticated Library is where the known console errors live — the BCED-4819 xverify
      report documents MIME-type script-bundle errors and 404 lazy-react-chunk fetches on that
      surface, so the C3 loop should have something real to emit there.
      **Do NOT weaken the bar to close it.** A scenario that requests its own error (this pass's
      404 probe) proves the loop reads the channel but cannot prove it emits a defect candidate,
      because declining to call a requested error a defect is the correct behaviour.

- [ ] **C2 is recorded OFF and has no automatic feeder — decide its shape when it comes up.**
      Not a defect and not dark: `run.probes` has a writer, the decision is in every run dir, and
      an operator can opt in per run. But nothing derives it. **Decide WHAT SHOULD FEED IT before
      writing:** the honest candidate is the scenario itself — these probes only make sense after
      a mutating operation, which is a `scenarioMutates(scenario)` predicate in the shape of the
      retired `scenarioPersists`. Whatever the feeder, C2 needs the live bar in its own right
      (it drives the browser and mutates product state), and its three probes are written against
      one feature's defect numbers, so **check their generality across features first** — that
      is the open question this pass deliberately did not answer.

## Thirteenth pass (with evidence)

Settles ITEM 1's credential question, runs the authenticated dispatch, and ANSWERS ITEM 2's
design question with a measurement. **The C3 live bar is still NOT met — but the blocker is no
longer a credential, it is a NEW defect found by this pass**, and it cannot be dispatched
around. See "Item 1" below and "Remaining after the thirteenth pass".

### Item 1 — the credential was never wrong; C3's EMIT half has no landing zone

- [x] **The credential is CORRECT and was never stale — the twelfth pass's diagnosis was wrong.**
      The operator re-supplied `mstr1` with a password that a byte-comparison showed **IDENTICAL**
      to the one already in `.env` — the value that got a screenshot-confirmed rejection. What
      settles it is a timeline the twelfth pass did not have: `.env` is unmodified since
      2026-07-30 17:53, and with that same value a PFPROBE run authenticated at **12:23** while
      the C3LIVE dispatch was refused at **13:51**. Same file, same bytes, 90 minutes apart.
      Exactly ONE `.env` on this host defines `QA_LIBRARY_DEFAULT_PASS` (main checkout: key
      absent; `~/.qa-skills`: no file), so both runs necessarily read the same value. The
      rejection was transient, not a stale password. **Verified with a SINGLE attempt**, which
      succeeded: `/MicroStrategyLibrary/app`, `document.title` "Library", Favorites (37), no
      password field in the DOM. A successful login resets the consecutive-failure counter, so
      the attempt cost nothing against the ~5-failure cap.
      **Method note worth keeping: byte-compare a re-supplied secret against the stored one
      BEFORE spending an attempt.** `grep '^KEY=' .env | cut -d= -f2- | { read v; [ "$v" = "$new" ] … }`
      prints only SAME/DIFFERENT and never the value. "The operator sent a fresh credential" and
      "the operator re-sent the one already on disk" are indistinguishable without it and call
      for opposite actions — the first is worth an attempt, the second is not.

- [x] **The authenticated dispatch RAN, through the production path, and the C3 loop surfaced
      real errors nobody asked for.** Run dir basename `c3auth1` (7 chars), `QA_BROWSER_LANES=1
      RUN_ID=C3AUTH node …/runStage.mjs execution`, `mark-scenario-dispatched` booked BEFORE the
      spawn, and the manifest's `task` forwarded **verbatim** to a real `qa-scenario-executor`.
      Read FROM DISK, not from the agent's report: `run.capture` written **fresh** on a run.json
      that had the key stripped (`c3Enabled:true`, `cliVersion 0.1.8`, both channels,
      `probed_at 06:54:44.625Z`), `run.probes.c2Enabled:false`, C3 block present in the
      dispatched prompt and **C2 block absent**. Scenario `pass`, 3/3 steps, four PNGs on disk;
      `004-dashboard-rendered-confirmed.png` opened and inspected — DSH_BasicGrid rendered with
      live data (2020 $2,239 / 2021 $4,648 / 2022 $8,796), selector row and city tab bar.
      The executor recorded **two 404s it did not request** — the lazy react chunks
      `mstr-vi-react-105` / `-106` — precisely the class the BCED-4819 xverify report documents
      on this surface, plus an unresolvable external `.gif` host.
      **Corroborated three independent ways, because an executor's prose is not evidence:**
      its returned result, the raw `.playwright-cli/console-*.log` lines, and `curl -k -o
      /dev/null -w '%{http_code}'` against both bundle URLs — **404 and 404**. That is strictly
      more than the twelfth pass achieved: unrequested errors, on the authenticated surface,
      surfaced by the loop.

- [ ] **THE BAR IS STILL NOT MET, and the reason is a NEW defect: C3's emit half has no landing
      zone.** This is not a prompting problem, not a scenario-choice problem, and not closable
      by dispatching again.
      The C3 block instructs: *"Emit any surviving error as a **product-defect candidate** … A
      console JS exception → `source:"console"`; a network `status>=400` or refused request →
      `source:"network"`."* The result contract **the same prompt mandates** has no
      defect-candidate array and no `source` field. `errors[]` carries a closed `code` enum
      (`PRODUCT_GAP` / `UI_CONTROL_ABSENT` / `OPERATION_ABSENT` / `TRANSIENT_ERROR` /
      `DEPENDENCY_BLOCKED` / `OTHER`) with nowhere to record which channel saw it. Repo-wide
      grep for `defect_candidate` / `defectCandidate`, and for a console/network `source` field:
      **zero production hits**. So a CONFORMING executor **cannot** emit what C3 asks for; the
      best move available is free-text `observations[]` — which is exactly what this executor
      did, and what the twelfth pass's 404-probe executor did. **Both behaved correctly.** The
      twelfth pass read that outcome as "no unexpected error existed to find"; the real cause
      was that there is nowhere to put one.
      **The detection chain downstream is orphaned too, which is the other half of the same
      defect.** `errorSignal.mjs` / `captureAdapter.mjs` / `errorChannel.mjs` implement the
      whole C3 apparatus — normalize into `ErrorSignal{channel,level,url,status,message,ts}`,
      cross-channel dedup, expected-failure allowlist, intermittency classification. Its ONLY
      production importer is `skills/qa-browser-test/benchmarks/t1Replay.mjs`, **a benchmark**.
      Nothing on the run path carries an executor's observation into it.
      So C3 is fed at BOTH ends and severed in the middle: capability probe → prompt → executor
      reads the channels (all working, all verified live, twice) → **no schema slot** →
      detection logic with no caller. Same "wired, never fed" class the tenth and eleventh
      passes catalogued, one segment further downstream.

### Item 2 — what should feed C2, decided against a measurement

The measurement changes the shape of the question: **the three C2 probes do not share a
generality class, so no single `c2Enabled` feeder is correct.**

Measured across **all 11 feature corpora on this host — 1085 dispatched scenarios**, each probe
scored for applicability (would it even make sense here?) and for already-covered (does the
plan's own step text already assert it? — the eleventh pass's retirement test):

| probe | applicable | features | already covered by plan text |
|---|---|---|---|
| P1 undo/redo → restore | **661 / 1085** | **11 of 11** | 30 |
| P2 residual sweep of source | **8 / 1085** | **2 of 11** | 2 |
| P3 config-dialog survival | **12 / 1085** | **2 of 11** | 9 |

**The loose numbers are a trap, recorded so nobody re-derives them.** A first pass with
permissive regexes gave P2 **56** and P3 **436**; spot-checking killed both. `\bmove\b` matches
BCIN-8211's *"across page moves"* (pagination) and even *"screen reader announces the sort
caret"*; the loose P3 was really "a mutating scenario that mentions a widget", which is not a
config dialog. Tightened to *an object relocated between containers* and *an actual
config/properties/settings surface*, P2 and P3 collapse to ~1% in 2 of 11 features.
**Parse note:** split `test_progress.md` on `^### scenario-\d+` **only** — `### Test` blocks are
sub-blocks INSIDE a scenario, so a bare `^### ` split over-counts **1587 vs 153** on BCED-4819
and 7025 vs 120 on BCIN-7624.

**Decision — feed the probes SEPARATELY, gated per probe.** Do not add one `scenarioMutates`
flag driving all three: that repeats one level down the exact coupling defect the twelfth pass
just removed between C2 and C3 — one flag answering three different questions — and here the
applicability differs by ~80x (11 of 11 features vs 2 of 11).

  - **P1 undo/redo** ← `scenarioMutates(scenario) && scenarioIsAuthoring(scenario)`. General;
    this is the one worth building first.
  - **P2 residual sweep** ← a relocation predicate (an object moved or deleted OUT of a source
    container). Narrow **by nature** — correctly narrow, not broken.
  - **P3 config-dialog survival** ← a config-surface predicate. Also narrow.

**`scenarioMutates` IS defensible in the retired `scenarioPersists`'s shape — for P1 — and the
retirement rule is exactly what separates them.** Same two tests, opposite verdicts:

  - `scenarioPersists`: matched **2 of 115**, AND both matches already carried the assertion in
    the plan's own steps (*"save … reload … re-read"*), AND the dirty-flag half was covered by
    the C1 invariant oracle → three independent reasons to retire.
  - `scenarioMutates` → P1: matches **661 of 1085**, and the plan text already asserts undo/redo
    in only **30** of them → the coverage is genuinely NEW, not duplicated. P2 and P3 are
    likewise not done elsewhere (already-covered 2 and 9). Reusing the shape is sound here
    precisely because the test comes out the other way.

**A defect in the C2 block text, found while checking generality: it hardcodes ONE feature's
defect numbers.** 5987 / 5989 / 5988 / 5982 are all `BCED-*` and appear nowhere outside
BCED-4819. Any of the other 10 features that opted C2 in today would receive a prompt citing
another feature's defect IDs as the rationale for probes that, for P2 and P3, do not apply to
it at all. Drop the numbers or source them per-run before C2 is fed anywhere.

**Still no default-on, unchanged by all of the above.** C2 drives the browser and mutates
product state inside the scenario's own budget, so even P1 needs its own live bar before it
ships on. `run.probes = {c2Enabled:false, reason}` remains the correct recorded state.

### How it was verified

- **Credential:** byte-comparison against `.env` (value never printed); `.env` mtime; PFPROBE
  vs C3LIVE screenshot mtimes; a single login; `--raw eval` on `location.href`, `document.title`,
  and a `#password`-absence DOM probe.
- **Dispatch:** `run.json` and `spawn_manifest_exec_scenario-01.json` read from disk after the
  stage; `events.jsonl` showing `scenario_start` + `spawn` booked before the executor ran.
- **The 404s:** executor result → raw console log → `curl`. Three sources, one conclusion.
- **The missing landing zone:** repo-wide greps for `defect_candidate`/`defectCandidate` and for
  a console/network `source` field (zero production hits), plus every import of
  `errorChannel.mjs` / `captureAdapter.mjs` / `errorSignal.mjs` outside their own directory and
  tests — one hit, a benchmark.
- **C2 generality:** 11 corpora / 1085 scenarios, loose and tight regex passes, with the loose
  pass spot-checked and discarded.

### Deviations

- **The executor spent a SECOND login attempt on an EMPTY password, by its own scripting error,
  and the prompt is what allowed it.** It sourced `.env` in one Bash call and ran the
  `fill --submit` in the NEXT one; each Bash call is a fresh shell, so
  `"$QA_LIBRARY_DEFAULT_PASS"` expanded to empty. The `${VAR:?}` guard did not fire because it
  ran inside the call that DID have the value. It diagnosed itself, re-sourced and re-filled in
  a SINGLE call, and got in. Two consequences worth carrying forward: the prompt's credential
  block should say **"in the same Bash call"** explicitly, and — more important —
  **an "Incorrect username and/or password" modal is NOT evidence the password is wrong**; it is
  equally the signature of an EMPTY one. That is very likely what the twelfth pass actually hit,
  and it is why that pass's screenshot did not mean what it appeared to mean.
- **`capture-finding` returned `RUN_NOT_ACTIVE`, and that is an artifact of the hand-built probe
  dir, not a product defect.** The run dir was assembled by hand and Stage 1 (`initStage.mjs`)
  — the only thing that opens a strategy-test run — never ran, so there is no `run_state.json`.
  The executor obeyed the contract exactly: it did not retry, did not call `begin`, and put the
  finding text into `observations[]`. The finding itself (Bash calls do not share shell state)
  is real and is on disk at `scenarios/scenario-01/attempts/1/scratch/finding.json`.
- **No `result.json` on disk**, same as the twelfth pass and for the same reason: the
  orchestrator's per-unit commit step persists it and this probe deliberately stopped at the
  executor's return. Not an executor contract failure.
- **`playwright-cli list` shows a CLOSED session as still open — third instance of that trap.**
  `close` returned 0 for `qa-c3auth` and the row stayed; a real command settles it —
  `--raw eval` exits **1** with *"The browser 'qa-c3auth' is not open"*. `qa-C3AUTH` closed and
  its row vanished, so the ghost is per-session, not universal. The two
  `qa-lane-probe-run-w1/w2` orphans were left alone as evidence, as instructed.
- **NO code changed in this pass.** Both items resolved to a measurement and a decision, so no
  ratchet, no SKILL.md budget, no spawn-timeout-budget gate and no silent-failure inventory was
  in play. `output/` is gitignored, so the run dirs are evidence on disk and not in the commit.
- **The branch was 9 commits BEHIND `origin/main` with nothing of its own** — the twelfth pass's
  work had already merged via PR #575 — so this pass fast-forwarded before writing, and the
  handoff edit sits on current `main`.

### Remaining after the thirteenth pass

- [ ] **Give C3 a landing zone — this is now the ONLY thing between the pipeline and a real C3
      defect candidate, and it is a code change, not a dispatch.** The executor already reads
      both channels and already finds real unrequested errors; it has nowhere to put them.
      Add a defect-candidate channel to the scenario result contract carrying at minimum
      `source: "console" | "network"`, `url`, `status`, `message`, `ts` — i.e. the `ErrorSignal`
      shape that `errorSignal.mjs` ALREADY defines, so the schema and the detection logic agree
      by construction instead of being two independent guesses. Update the C3 block to name the
      new field (today it names a field that does not exist). Then re-run exactly this pass's
      C3AUTH recipe — the surface is known-good and known-noisy — and the bar closes on the
      first dispatch. Do NOT weaken it to `errors[].code = "OTHER"`: that discards the channel,
      which is the one fact C3 exists to record.
- [ ] **Wire the C3 detection chain to the run path.** `dedupeSignals` / `applyAllowlist` /
      `classifyIntermittency` are implemented, tested, and imported by nothing but a benchmark.
      Once candidates land in the result, Stage 8/9 triage is where they should flow — the C3
      block already promises "dedup happens only at Stage 8/9 triage", and today nothing there
      dedups anything.
- [ ] **Build C2's per-probe feeders, P1 first, and strip the BCED defect numbers.** Decision,
      evidence and the three predicates are above; P1 (`scenarioMutates && scenarioIsAuthoring`,
      661/1085 scenarios across 11 of 11 features) is the only one with the generality to be
      worth building first. C2 still needs its own live bar before default-on because it drives
      the browser and mutates product state.
- [ ] **Say "in the same Bash call" in the prompt's credential block.** A real executor lost a
      login attempt to this, and the resulting modal is indistinguishable from a wrong password —
      which is what sent the twelfth pass chasing a credential that was correct all along.

## Fourteenth pass (with evidence)

Closes both C3 items left by the thirteenth pass: defect candidates now have a durable scenario
result contract, and Stage 8/9 triage consumes that contract on the production reporting path.
It also closes the credential-prompt follow-up. **The authenticated C3 live bar is met.**

### What landed

- [x] **A canonical `defect_candidates[]` landing zone.** Each candidate carries the
      `ErrorSignal` identity as both `source` and `channel` (`console` or `network`) plus
      `level`, `url`, `status`, `message`, and `ts`. The reader accepts the pre-landing
      channel-only shape for compatibility, rejects unknown/missing/mismatched identities
      visibly, and never rewrites the raw scenario result.
- [x] **C3 detection is wired into Stage 8/9.** The final-report stage runs candidate triage
      before report resume or dispatch. It reads each durable scenario attempt, validates the
      candidate contract, applies the existing allowlist, deduplicates across console/network,
      classifies intermittency across attempts, and writes:
      - `defect_candidates_triage.json` with raw, valid, allowlisted, deduplicated, surviving,
        and failure counts;
      - `product_defects.jsonl`, the existing Stage 9 input, only when candidates survive.
      A rerun replaces derived output, removes a stale store when nothing survives, and keeps
      malformed/unreadable inputs visible in `triage_failures`.
- [x] **Final-report accounting is explicit.** The reporter receives both artifacts and is told
      to distinguish raw observations, allowlist/dedup removals, surviving product-defect
      candidates, and triage failures.
- [x] **Executor contract and prompts agree.** The Claude and GitHub executor definitions are
      byte-identical, the C3 block names `defect_candidates[]`, console/network examples carry
      both identity fields, and C2 remains absent unless explicitly enabled.
- [x] **Credential use is now one shell.** The executor prompt requires sourcing `.env`,
      checking both variables, and submitting the login in the same Bash call. The scenario
      runner snapshot changed only for this deliberate contract correction.
- [x] **Serial scratch-only dispatch is covered.** The live run exposed that serial execution
      creates `attempts/1/scratch/` while writing canonical `result.json`. Triage now counts
      only attempt directories that contain a durable result and otherwise falls back to the
      canonical serial result; the regression was reproduced red and fixed green.
- [x] **Representative selection is numeric and deterministic.** Cross-channel dedup chooses
      the lowest numeric timestamp, then channel/url/status/message as its stable tie-breaker;
      the regression pins the multi-digit case where textual ordering would put `10` before `2`.

### Live acceptance — `C3AUTH2`

Run evidence is gitignored and remains on disk at
`output/qa-browser-test/C3AUTH2/runs/c3auth2`.

- Production execution wrote a fresh capture probe:
  `c3Enabled:true`, CLI `0.1.8`, console and network both true; the same run records
  `probes.c2Enabled:false`.
- `mark-scenario-dispatched` booked generation 1 before a real `qa-scenario-executor` received
  the manifest task. One authenticated login reached `/MicroStrategyLibrary/app`; the
  `DSH_BasicGrid` dashboard rendered live values (2020 `$2,239`, 2021 `$4,648`,
  2022 `$8,796`). Three screenshots are under
  `scenarios/scenario-01/attempts/1/screenshots/`.
- The persisted scenario result is `pass` (3/3 steps, no execution errors) and contains
  **16/16 schema-valid candidates** with both `source` and `channel`. It captured the
  unrequested `mstr-vi-react-105` and `mstr-vi-react-106` failures through BOTH console and
  network, preserving both channels as evidence.
- Production final-report dispatch ran the new triage first:
  **16 raw / 16 valid / 0 allowlisted / 7 deduplicated / 9 surviving / 0 failures**.
  `product_defects.jsonl` contains nine Stage 9-readable records; the two bundle candidates
  each retain `evidence.channels:["console","network"]`. The emitted final-report manifest
  references both the accounting artifact and product-defect store.
- The isolated `qa-c3auth2` browser is closed; a follow-up eval exits 1. Pre-existing browser
  sessions were not touched.

### Verification

- Focused C3/reporting/credential suite: **139 passed / 0 failed** across 8 files.
- Full `npm test`: **16,236 Vitest passed** (1,334 files; 12 tests and 1 file skipped),
  isolation gate **12 suites green**, bats **105 passed / 0 failed** (2 skipped), cleanup
  **13 passed / 0 failed** — all four gates green.
- `npm run ratchet:qbt`: no regressions.
- `npm run ratchet:trace`: 27 trace calls across 13 modules, no improvable baseline entries.
- `git diff --check`: clean; executor mirrors: byte-identical; new production modules:
  all below 200 lines.

### Remaining after the fourteenth pass

- [ ] **C2 remains deliberately disabled.** Its per-probe feeder decision from the thirteenth
      pass is unchanged: build P1 (`scenarioMutates && scenarioIsAuthoring`) first, gate P2 on
      relocation, gate P3 on a configuration surface, strip feature-specific BCED defect
      numbers, and require a separate live bar before any default-on change.
- [ ] **Tune C3 policy from real runs, not this landing change.** The live store correctly
      preserves nine unallowlisted candidates, including external image timeouts and aborted
      auth/telemetry calls in addition to the two bundle failures. Stage 9 can now triage them;
      any stable environment-specific noise should be added to the explicit allowlist only
      after repeated-run evidence. No candidate was silently suppressed here.

## Fifteenth pass (with evidence)

Implements the thirteenth pass's per-probe C2 decision without changing the recorded default.
**C2 remains OFF by default and has NOT cleared its authenticated live bar.** The code-side
feeders are complete; the exact live blocker is recorded below.

### What landed

- [x] **The pre-existing main-root-sensitive test failure is fixed separately.** From the main
      checkout at `6bfa200c`, the focused test reproduced red because the correct
      `/Users/xuyin/Documents/Repository/qa-skills/output` contains the ambiguous character
      substring `skills/output`. The redundant negative assertion now rejects the exact
      structural regression path `<repo>/skills/output`; the positive exact-path assertions
      are unchanged, production code is untouched, and focused + full gates were green before
      the atomic commit `fac9e082`.
- [x] **C2 has three independent scenario feeders behind the existing explicit run opt-in.**
      `derivePhase2PromptOpts` no longer produces or consumes one shared scenario-level
      `c2Enabled` result. It produces:
      - P1 `undoRedo` from `scenarioMutates(scenario) && scenarioIsAuthoring(scenario)`;
      - P2 `residualSweep` only when relocation/deletion of a relocatable object is stated
        together with a source/original container;
      - P3 `configDialog` only when the scenario names a configuration, config, properties,
        or settings dialog/panel/window/drawer/modal/editor/page/screen/surface/pane.
      `run.probes.c2Enabled` remains the run-level safety switch and is still written `false`
      by default. An operator opt-in merely permits the three predicates to select probes; it
      does not make an inapplicable probe appear.
- [x] **The generic C2 prompt renders only selected probes.** An empty selection renders no C2
      section. The old direct `opts.c2Enabled:true` path is deliberately ignored and pinned by
      an integration test, so one shared feeder cannot silently return.
- [x] **Feature-specific defect rationale is gone.** The generic prompt contains none of
      `5987`, `5989`, `5988`, or `5982` and no `BCED-*` identifier. No replacement rationale
      was invented from another feature; future run-specific rationale must come from that
      run's inputs.
- [x] **C3's completed contract and Stage 8/9 path are unchanged.** The focused suite exercises
      the `defect_candidates[]` output contract, capture decision, candidate validation,
      allowlist, cross-channel dedup, intermittency classification, durable triage artifacts,
      and final-report stage ordering alongside the new C2 tests. No C3 production module,
      allowlist entry, executor schema, or Stage 8/9 policy changed.
- [x] **Corpus-backed review tightened P1 and P2 before handoff.** P1 mutation intent now comes
      from executable scenario or acceptance-check actions, falling back to the structured
      `operation` only when there
      are no actions. Imperative mutations and invoked mutation commands count; assertions,
      unavailable/disabled operations, and noun phrases such as “open the Format properties
      panel” do not. `report editor` is recognized as a real authoring surface. P2 accepts a
      direct source relocation or an adjacent relocation-action/source-removal assertion pair;
      it does not combine unrelated pagination, object inspection, and folder navigation.
- [x] **Coverage-contract v2 acceptance checks keep their action semantics.** Parsed v2 units
      carry only `setup_steps` and check IDs. Before C2 selection, the dispatch path rejoins
      acceptance-check IDs with their frozen manifest-owned `action`/`expected` fields. Serial,
      parallel, prep-batch, and dispatch-time prompt revalidation now pass the same frozen
      manifest into this pure normalization.
- [x] **Legacy v2 iteration checks fail closed instead of guessing.** Their frozen schema stores
      dimension/value/fixture but no executable action or expected result, while
      `source_scenarios` stores only id/title/priority. A BCIN-8337-shaped regression pins that
      these units select no C2 probe even when the run is opted in; deriving mutation intent
      from titles or “drive it to the state” prose would make negative scenarios unsafe.

### TDD evidence

- New predicate/selection tests first failed at import, then with **10 expected behavioral
  failures** against explicit false stubs; the implemented pure predicates made all cases green.
- Phase-2 option tests then failed **4** cases against the old shared `c2Enabled` output; the
  independent `c2Probes` derivation made them green.
- Selective renderer tests failed **5** cases against the old all-probes block, including the
  four feature-specific numbers; selective generic rendering made them green.
- Real prompt/stage integration then failed **3** old shared-gate expectations; the prompt
  assembly now consumes only `c2Probes`, and an opted-in authoring-format scenario receives P1
  while P2/P3 remain absent.
- Independent review supplied three corpus-backed regressions. Before the correction,
  `npx vitest run skills/qa-browser-test/scripts/test/scenario-execution/c2ProbeSelection.test.mjs`
  reported **3 failed / 20 passed**: the negated Copy Group scenario selected P1, report-editor
  authoring was missed, and three unrelated P2 clauses combined into one false positive. The
  action-first, same-clause implementation made that exact file **23/23 green**.
- Re-review then exposed the missing adjacent-step and v2 shapes. Four added corpus-shaped
  cases first reported **4 failed / 23 passed**: BCDA-8653-style unsuccessful configuration,
  a v2 setup mutation, and v1/v2 move-then-source-removal scenarios. After the predicate fix,
  the same file is **27/27 green**. A separate v2-manifest hydration test first reported
  **1 failed / 14 passed** in `phase2Wiring.test.mjs`; it is now **15/15 green**.
- Final review replayed the literal Markdown command `kebab ▸ **Move to**` and found P1
  still false while P2 was true. The exact regression first reported **2 failed / 29 passed**;
  markup normalization made the predicate file **31/31 green**. Prompt-level tests now also
  assert frozen v2 semantics reach serial, parallel, and prep-batch emitted requests.
- Ship review found that dispatch-time prompt revalidation omitted the manifest used at prep,
  so the added prep→dispatch regression failed with `PREPARED_BATCH_STALE`; threading the same
  manifest through the rebuild made it green. Exact BCED-4819 negative-affordance regressions
  also failed red before `inspect/confirm ... absent` stopped counting as a mutation. P2 now
  requires a real mutating action while still permitting its adjacent source-removal assertion.
- Adversarial replay then correlated unsuccessful-operation evidence to each action:
  `expected`, `expected_result`, or a related adjacent assertion suppresses that action for
  P1/P2 without erasing an earlier successful mutation, while a config surface named only in a
  hydrated `expected` still selects P3. Positive/negative command-label states remain
  non-actions, but imperative actions whose result later appears or exists remain mutations. Drag
  and prefixed context-menu/source-first relocation forms are covered; unavailable configuration
  surfaces suppress P3 without suppressing unrelated successful actions. Explicit
  `mode:consumption` cannot be overridden by incidental editor prose, picker comparisons and
  disabled command labels remain non-mutations, and common filter/control/grid/image plus
  dashboard/report relocation vocabulary is covered without loosening the source-container
  requirement.

### Corpus replay after review

- From the real BCDA-8653 run on disk, scenarios 18 and 19 now select
  `undoRedo:false` and retain `configDialog:true`.
- From the real BCED-4819 move run on disk, scenarios 065, 067, 069, and 071 now select both
  `undoRedo:true` and `residualSweep:true`; each expresses the Markdown-formatted command
  “Move to New Page/Chapter” followed by removal from “the source.”
- From the later BCED-4819 xverify run, negative context-menu scenarios 22 and 117 and the
  destination-picker comparison in scenario 14 now select `undoRedo:false`; inspecting an
  absent command or opening a picker to compare its surface is not the same as executing it.
- BCFR-3695 scenario 34 remains selected for P1 by design because it executes “Update the
  answers ... and click Apply” while explicitly in edit mode. Whether that authoring-state
  change has a meaningful Undo/Redo path belongs to the authenticated live bar; the default-off
  gate prevents this heuristic boundary from driving the browser without operator opt-in.
- The current 1,082-scenario host list that uses the later BCED xverify plan has zero P2
  selections because that xverify plan contains copy/undo scenarios, not the four move
  scenarios above. The explicit move run is therefore retained as the positive corpus bar
  rather than weakening P2 until unrelated copy/navigation text matches.

### Authenticated live bar — not run, default remains OFF

No authenticated browser mutation was attempted:

- `npx` and `playwright-cli` are installed.
- `/Users/xuyin/Documents/Repository/qa-skills/.env` exists but defines neither
  `QA_LIBRARY_DEFAULT_USER` nor `QA_LIBRARY_DEFAULT_PASS`.
- A key-name-only scan of every `.env` below `/Users/xuyin` found **zero**
  `QA_LIBRARY_*_PASS` definitions. No value was printed or copied.
- Therefore **zero login attempts were spent**, no browser session was opened, and no product
  object was changed. An unauthenticated or synthetic prompt-only run would not meet this bar,
  so it was not substituted for live evidence.

This is why `run.probes.c2Enabled:false` remains unchanged. Do not make C2 default-on from the
unit/integration evidence below.

### Verification

- Final focused C2 dispatch/execution suite after adversarial reconciliation:
  **335 passed / 0 failed** across 12 files. The selector-specific suite is **156/156** across
  five files; the extracted outcome/config helpers and main selector are **66/52/162** lines,
  and every touched test module is at most **198** lines.
- Focused C2/C3 plus serial, parallel, and prep-batch dispatch suite:
  **255 passed / 0 failed** across 14 files.
- `npm run ratchet:qbt`: no regressions.
- `npm run ratchet:trace`: 27 trace calls across 13 modules, no improvable baseline entries.
- The first full `npm test` attempt ran during three concurrent full suites in other worktrees:
  **16,256 Vitest passed**, while 6 unrelated `qa-plan-gap-miner` subprocess cases timed out at
  their 20-second caps before creating run directories; isolation (12 suites), bats (105), and
  cleanup (13) were green. Both failed files passed alone immediately afterward: **7/7**.
  This contention run is diagnostic evidence, not the required final green full-suite result.
- Fresh uncontended `npm test` before review: **16,263 Vitest passed** (1,335 files; 12 tests and 1 file
  skipped), isolation gate **12 suites green**, bats **105 passed / 0 failed** (2 skipped),
  cleanup **13 passed / 0 failed** — all four gates green.
- Final attached `npm test` after the review corrections: **16,266 Vitest passed** (1,335 files;
  12 tests and 1 file skipped), isolation gate **12 suites green**, bats **105 passed /
  0 failed** (2 skipped), cleanup **13 passed / 0 failed** — all four gates green.
- Final attached, uncontended `npm test` after corpus replay and v2 wiring:
  **16,278 Vitest passed**
  (1,336 files; 12 tests and 1 file skipped), isolation gate **12 suites green**, bats
  **105 passed / 0 failed** (2 skipped), cleanup **13 passed / 0 failed** — all four gates
  green.
- One preceding full run overlapped a separate `aa2c` worktree suite and timed out three
  pre-existing `qa-plan-gap-miner` subprocess cases at their 20-second caps. After the other
  process ended, the affected file passed **3/3 in 3.45s**, then the uncontended full result
  above passed. This was host contention, not accepted as the final gate.
- During ship verification, one full run reported a lone `ready-defects` orchestrator fixture
  left at `notification_status:"pending"`. The exact file then passed **25/25** over five
  consecutive isolated runs. A later run observed newly added adversarial selector cases while
  their files were still being written; those cases were preserved, reconciled, and split below
  the module limit rather than discarded. Neither diagnostic run is accepted as the final bar.
- Final stable, uncontended `npm test`: **16,347 Vitest passed** (1,339 files; 12 tests and
  1 file skipped), isolation gate **12 suites green**, bats **133 passed / 0 failed**
  (2 skipped), cleanup **13 passed / 0 failed** — all four gates green.
- Final post-review `npm test`: **16,412 Vitest passed** (1,341 files; 12 tests and 1 file
  skipped), isolation gate **12 suites green**, bats **133 passed / 0 failed** (2 skipped),
  cleanup **13 passed / 0 failed** — all four gates green.
- `git diff --check`: clean.

### Remaining after the fifteenth pass

- [ ] **Version the coverage manifest before enabling C2 for iteration-only v2 units.** New
      manifests need authoritative executable source steps or explicit per-probe applicability.
      Existing schema-2 iteration checks intentionally remain off because their persisted
      dimension/value-only shape cannot distinguish a mutation from a negative assertion.
- [ ] **Run the authenticated C2 bar before any default-on change.** Supply the Library
      credential keys in the gitignored `.env`, use an isolated scratch object/session, and
      exercise each independently selected mutating behavior: P1 undo/redo restores the
      authored post-operation state; P2 leaves no residual in the named source container; P3's
      genuine config surface opens and saves. Persist the generated prompt, result, screenshots,
      cleanup proof, and closed-session check from disk. Stop after one failed login attempt.
- [ ] **Tune C3 policy only after repeated authenticated runs.** The single `C3AUTH2` run remains
      insufficient evidence to allowlist external image, auth, or telemetry noise. This pass
      adds no allowlist entries and suppresses no candidate.
