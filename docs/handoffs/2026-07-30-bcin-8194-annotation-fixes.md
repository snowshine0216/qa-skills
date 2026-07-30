# Handoff — BCIN-8194 annotation fixes (Stages 1–3 done, Stages 4–6 remain)

**Date:** 2026-07-30
**Plan:** [`plans/2026-07-30-bcin-8194-annotation-fixes.md`](../../plans/2026-07-30-bcin-8194-annotation-fixes.md)
**Source finding set:** `output/.annotations/qa-plan-orchestrator/BCIN-8194/20260728T034041Z-020d2b9d.jsonl`
**Run under analysis:** `output/qa-plan-orchestrator/BCIN-8194/runs/20260728T034041Z-020d2b9d`

## Goal

Close every annotation the operator filed against the BCIN-8194 pilot run — 8 rows, 6
distinct targets, 14 individual items that cluster into 7 root causes. The plan stages them
cheapest-and-most-leveraged first. **Stages 1 (dashboard), 2 (phase-0 credentials) and 3
(evidence fidelity, reach and freshness) are complete and merged to `main`. Stages 4–6 are
untouched.**

## Branch + PR

- Branch: `claude/qa-plan-orchestrator-fix-cf00f1`
- Worktree: `.claude/worktrees/qa-orchestrator-wiki-phase7-e15f15` — **preserved on operator
  instruction**, not to be removed after merge
- VERSION at time of writing: `0.15.78.0`
- Merged: [#523](https://github.com/xuyin_mstr/qa-skills/pull/523) (Stage 3), merge commit
  `f34ba617`. Stages 1–2 landed earlier on the same branch.

## Environment & ports

Nothing new to bring up. Node 22+ via nvm; `npm test` runs all four gates.

**One setup step that is easy to miss and cost real time here:** a fresh worktree has an
EMPTY `node_modules`. Run `npm ci` in the worktree before trusting any test result — see
Gotcha 1.

The run-trace dashboard, for reading any run including this one:

```bash
node tools/run-dashboard/server.mjs --port 4318
```

Then `http://127.0.0.1:4318/#qa-plan-orchestrator/BCIN-8194/20260728T034041Z-020d2b9d`.
Port 4317 is the operator's own long-running instance; do not fight it for the port.

## Done (with evidence)

- [x] **Stage 1 — the dashboard files a subagent output under outputs, never inputs.**
  Closes annotations P1.3 ("why github output is listed as input"), P2.5.1 ("coverage
  spine.json is listed in output") and P2.5.2 ("the agent, prompts, table is malformed") —
  all three were one defect, `promptsBlock` emitting both the prompt and the output path of
  every llm call under the `inputs` heading.
  - `lib/run-trace/dashboard/viewModel.mjs` — `prompts[]` / `agent_outputs[]` split;
    `manifest_path` added to the llm row.
  - `tools/run-dashboard/static/dashboard.html` — real `<table class="prompts">`
    (agent | attempt | file), new outputs block, heading corrected.
  - `tools/run-dashboard/server.mjs` — `.diff`/`.patch` added to `TEXTUAL`.
  - Evidence: on the real BCIN-8194 report, **0** input rows that are an output of some
    phase (was 11, one per llm call). Verified through the live server, not only fixtures.
  - Tests: 20 new. **2984 green** across `tests/ lib/ tools/`, including `tracePurity`.

- [x] **Isolation gate is runnable in a worktree.** `test-support/resolveVitestBin.mjs`
  (new) asks Node for `vitest/package.json` and derives the binary from its directory;
  `test-support/isolationGate.mjs` uses it instead of joining onto `repoRoot()`.
  - Evidence: with the worktree's `node_modules` temporarily moved aside, the OLD hardcoded
    path does not exist while the new resolver returns the main checkout's
    `vitest.mjs` (`exists -> true`). `npm run test:isolation` passes; `test-support/` is
    378 tests green.

- [x] **Stage 2 — phase 0 stops lying about credentials.** Closes P0.a
  (`confluence_page_title / missing_env`), P0.b (`jira_feature_summary / no_summary` on an
  issue that has one) and P0."1 error, should surface it". The diagnosis in the old Stage 2
  prompt held exactly; nothing had to be re-derived.
  - `lib/jira/issueSummaryFetcher.mjs` — `fetchIssueSummaryOutcome()` over six terminal
    states; `fetchIssueSummary` is now a one-line wrapper (`outcome.summary`) with its
    `Promise<string|null>` contract intact, so no caller changed.
  - `scripts/lib/phase0/credentials.mjs` (new) — merges `process.env` with `loadDotenv()`,
    and `confluenceEnv()` falls back to the confluence CLI profile via
    `resolveConfluenceReadConfig`, carrying the profile's context path across so the v2
    base is the `/wiki` one. Bearer profiles are declined, not adopted (the title fetcher
    is Basic-only).
  - `scripts/lib/phase0/jiraSummaryEnrichment.mjs` (new) — the jira twin of
    `confluenceTitleEnrichment.mjs`, with a pure `classifyJiraSummaryOutcome`.
  - `confluenceTitleEnrichment.mjs` — `MISSING_ENV` moved to `FAILED_OUTCOMES`.
  - `lib/run-trace/dashboard/viewModel.mjs` — `errors_recorded` now counts failed steps as
    well as failed stages (see Gotcha 10).
  - Evidence: **live smoke 2/2 ok** against real Jira + Confluence with this machine's
    actual `.env` + CLI profile, resolving two genuinely different hosts
    (`strategyagile.atlassian.net` for Jira, `microstrategy.atlassian.net/wiki` for
    Confluence). Plus an end-to-end no-credentials run through the real
    `stageRollup` → `analyzeErrors` → `buildRunDetail` chain: `errors_recorded: 2`,
    `closed_with_recorded_errors`, two distinct `missing_env` rows in `steps_by_path`.
  - Tests: 76 new. **3060 green** across `tests/ lib/ tools/`; qa-plan-orchestrator suite
    **5250 green**; both ratchets clean.

- [x] **Stage 3 — evidence fidelity, reach and freshness.** Closes P1.1, P1.2, P1.4 and the
  operator's requirements 3 and 5. All seven steps landed; the plan's Stage 3 section
  records the four deviations.
  - **Step 1 — phase 1 declares its real evidence.** New `scripts/lib/cli/phase1EvidenceOutputs.mjs`,
    wired into `phaseDeclaredIo.mjs`. Declared PER REQUESTED FAMILY, not as the plan's flat
    list of eight: a flat list declares `figma_metadata_` on a run with no figma family, and
    a `declared: true` output that is absent is a permanent `missing_declared_artifact`.
    Evidence: against the real 2026-07-28 run dir, **13 declared phase-1 outputs, was 4**
    (check 3.2 wants ≥ 12); 12 of the 13 present, the raw-diff index absent because that run
    predates the requirement — which is the signal working, not a bug.
  - **Step 2 — confluence fetch protocol.** `scripts/lib/evidence/confluenceRenderContract.mjs`
    holds the signature and the protocol text that quotes it, so the rule an agent is given
    and the rule a test asserts cannot drift. Prepended to the confluence family
    requirements, mirrored into `skills/confluence/SKILL.md`, appended to `drafts/inbox.md`.
    Evidence: `confluence read --help` on this machine reads
    `--format <format> Output format (html, text, markdown) (default: "text")` — the plan's
    diagnosis confirmed against the real CLI, not inferred.
  - **Step 3 — full linked-key expansion.** Pure `evidence/linkedKeySet.mjs` +
    `evidence/linkedKeySetIO.mjs`; the jira artifact must now carry a
    `## Linked Key Inventory` table and the rendered GitHub prompt NAMES every key it
    resolved. The scan reads a table's `key` COLUMN rather than regexing the document —
    `TC-4`, `AC1` and `11.6.0800.00197` all match a naive key pattern.
  - **Step 4 — Jira comment harvesting**, across the feature and every linked key, with the
    key-link rule for traceability rows intact.
  - **Step 5 — raw diff capture.** Pure `evidence/rawDiffSplit.mjs` (splitter + index
    renderer) and `evidence/rawDiffLedger.mjs` (io records, index reconciliation, the
    check-3.7 recall comparison). Evidence: byte-exact reassembly and `git apply --check`
    both asserted against REAL `git diff` output in a real temp repo — a hand-written
    fixture would only prove the splitter agrees with the fixture.
  - **Step 6 — reuse staleness.** Pure `evidence/evidenceStaleness.mjs`, I/O in
    `evidence/evidenceFreshness.mjs`, wired into phase 0 behind the existing reuse block.
    Evidence: **live against real Jira with this machine's credentials** — BCIN-8194
    `fields.updated` is `2026-07-27T04:30:56.640-0400` against an artifact fetched
    `2026-07-17`, **10 days of real drift**, recorded as a `failed` step naming both dates.
  - Tests: 100 new. **3130 green** across `tests/ lib/ tools/`; qa-plan-orchestrator suite
    **5390 green**; both ratchets clean.


## Remaining (ordered)

Stages 4–6 of the plan, unchanged. Each is independent of the others except that Stage 6 is
the design-heavy one and should land last.

- [ ] **Stage 4 — make the spine's reach visible** (P4a). `coverage_spine.json` declared as
      an `in` for every phase that reads it, plus `xf_audit.json` and
      `objects_to_create.json`. **Follow the precedent PR #506 set for qa-browser-test**
      (13 of 13 stages declaring inputs, each grounded in its own read site — see
      `docs/handoffs/2026-07-30-declared-inputs-and-report-provenance.md`). That work
      covered the other skill only; this stage is its qa-plan-orchestrator counterpart.
      **Stage 3 built the machinery you want here:** `cli/phase1EvidenceOutputs.mjs` is the
      worked example of a grounded per-phase declaration table, and
      `test/cli/phaseDeclaredIo.phase1Evidence.test.mjs` is the shape its test takes.
- [ ] **Stage 5 — every subagent has a role and a model** (P4b.1, P4b.2), including the
      spawn-time `HALT_AGENT_IDENTITY_UNRESOLVED` assertion.
- [ ] **Stage 6 — the collapse gate asks, and the answer is kept** (P2.5.3).

### Manual verification still owed on Stage 3

None of these gates correctness; all three are EYE checks the plan classifies as
irreducibly manual.

- **3.8 (the real one) — spot-check ~5 of the 21 traceability rows against live GitHub.**
  Does `web-dossier#23871` really auto-select `items[0]`? Is `productstrings#16260` still
  open? This IS the operator's "recheck pr analysis" annotation (P1.2) and cannot be
  automated, because it is a judgment about whether the evidence is TRUE. The 21 ids are in
  `scripts/test/evidence/fixtures/github_change_set_BCIN-8194.golden.json`.
- **3.7 — the recall re-run.** The golden fixture and `compareChangeSetRecall` are landed
  and tested, so the comparison is one call; what is missing is a phase-1 GitHub dispatch to
  compare against, and a full BCIN-8194 regen is explicitly out of scope for this plan.
- **3.9 — a raw patch renders readably in the artifact viewer.** Stage 1 added the `.patch`
  content type; no run has produced a patch yet, so there is nothing to look at until one
  does.

## Deviations

Stage 3's four deviations are recorded in the plan file's Stage 3 section, not repeated
here. In short: the phase-1 declarations are per requested family rather than a flat list of
eight; the staleness verdict lives in `evidenceStaleness.mjs` rather than in
`evidenceReuseContract.mjs` (module-size ratchet); the index reconciliation is non-blocking;
and check 3.7 landed as the golden fixture plus a recall comparator rather than as an
executed re-run.

Two further decisions were taken during Stage 1 that were not in the approved plan. Both are
reversible and both are recorded in the plan file's Stage 1 section:

1. **The outputs column heading changed from `outputs — declared out` to `outputs`.** Once
   subagent outputs moved into that column the old heading was false — those files are
   precisely the ones a phase does NOT declare. The two sources are now named by sub-heading
   (`files declared out`, `files subagents wrote back to this phase`) instead.
2. **The dispatch manifest gets its own input row** rather than sharing the prompt's, so a
   phase-1 dispatch shows two input files. The manifest is as much an input as the prompt.

## Gotchas & landmines

1. **A fresh worktree has no `node_modules`, and the failure looks like a code failure.**
   This cost about an hour. `npx` and `npm run` work anyway, because the worktree sits
   inside the main checkout and Node's resolution walks UP — so the suite appears runnable.
   Anything using an explicit `<repoRoot>/node_modules/...` path does not walk up, and fails
   with `MODULE_NOT_FOUND` / `ENOENT`. Before the fix above this took out the isolation gate
   and both `vitestConfigParity` tests, and it is the most likely cause of the subprocess
   suites timing out. **Run `npm ci` in the worktree first.**

2. **The full vitest gate cannot complete on this machine under load.** It gets SIGTERMed
   around 25 minutes with individual files taking 13–24 minutes, all of them
   subprocess-spawning suites (`defects-analysis`, `fix-script-failure`,
   `qa-plan-gap-miner`, `strategy-object-inventory`). `test-support/isolationGate.mjs`'s own
   header documents these as "load-sensitive and nondeterministic on a contended machine".
   For a scoped change, `npx vitest run tests/ lib/ tools/` (2984 tests, ~55s) is the
   practical gate; check importers by grep to justify the narrowed scope.

3. **`vitest/vitest.mjs` is not in vitest's exports map.** `require.resolve` on it throws
   `ERR_PACKAGE_PATH_NOT_EXPORTED`. Resolve `vitest/package.json` and take its directory —
   that is why `resolveVitestBin.mjs` looks indirect.

4. **`tools/run-dashboard/static/dashboard.html` has no bundler and `boot()` fetches on
   load.** The render tests build the DOM with jsdom WITHOUT running scripts, stub `fetch`,
   then evaluate the inline `<script>` in a `vm` context whose global is that window.
   Top-level `function` declarations become properties of the global (so `phaseRow` is
   callable); top-level `const` does not. Do not convert a render function to a `const`
   arrow or the test loses its handle.

5. **The dashboard page scrolls sideways.** Pre-existing, and it is the "Run record" card,
   not the new tables — A/B'd against an unmodified instance on port 4317. Not fixed.

6. **Screenshot capture through the browser pane returns blank frames** against this
   dashboard. Layout was verified numerically instead (element widths, overflow, row
   heights). The visual polish check for Stage 1 is still unperformed by a human.

7. **Do not delete this worktree.** The operator asked for it to be preserved.

8. **Two jsdom harnesses nearly landed for one page.** Main added
   `tools/run-dashboard/tests/dashboardPage.test.mjs` (provenance banner) while Stage 1 was
   in flight, using `new JSDOM(html, { runScripts: 'dangerously' })`. `phaseCardRender.test.mjs`
   was converged onto that idiom at merge — do not reintroduce a second way to load the page.

9. **Run the ratchets, not just the suites.** `npm run ratchet:trace` and `npm run
   ratchet:qpo` are separate gates that `npm test` does not cover. Both green at merge.

10. **`errors_recorded` is failed stages PLUS failed steps now.** It used to be
    `bucket.failures.length` alone, which is `errors.failed_stages` — `kind: "stage"` rows
    with `lifecycle: "fail"`. A failed STEP moved a phase off `closed_clean` and then
    appeared in no number a reader looks at. Stage 2 added `recordedErrors(attempts,
    failures)` in `viewModel.mjs`; the chip, the disposition label and the run headline all
    go through it. If you add a third source of recorded errors, add it there, not at one
    of the three call sites.

11. **Clearing `CONFLUENCE_*` no longer means "no credentials".** Since phase 0 falls back
    to `~/.confluence-cli/config.json`, a test that stubs the env empty will silently use
    the developer's real profile and stop testing the missing_env path. Both enrichers take
    an injected `{ credentials }`; use it. The same trap applies to `JIRA_*` now that
    `loadDotenv()` is actually called.

12. **Mock the fetchers with `importOriginal`, never a bare object.** The enrichers build
    their `SKIPPED_OUTCOMES`/`FAILED_OUTCOMES` sets from the outcome constants at module
    load, so a `vi.mock` returning a subset poisons the classifier with `undefined` members
    and fails at import. Two test files hit this. Use
    `async (importOriginal) => ({ ...(await importOriginal()), fetchX: vi.fn() })`.

13. **The subprocess suites really are flaky under full-suite load.** Across three
    consecutive `npx vitest run skills/qa-plan-orchestrator/` runs, `runPhase0_5.smoke`
    failed once, `runShPhaseLogs` failed once (`spawnSync` `status: null`, i.e. killed by a
    signal), and the third run was clean — different files each time, all of them
    subprocess-spawning, all passing in isolation. Confirm any such failure in isolation
    before treating it as real.

14. **Two size ratchets will stop you, and neither is optional.** `npm run ratchet:qpo`
    enforces 200 lines per module and 50 per function under
    `skills/qa-plan-orchestrator/scripts/lib/`, and it reports an unassigned violation
    separately from an oversized one. Stage 3 tripped it seven times and the fix was always
    to split, never to widen `assignments.json`. `npm run ratchet:trace` enforces a per-module
    FLOOR on `appendTrace` calls; a NEW module that traces has to be added with
    `node test-support/trace-ratchet/cli.mjs --update`, which raises floors and prunes fixed
    violations but REFUSES to write if anything regressed. Neither is covered by `npm test`.

15. **Two newer gates landed on main during Stage 3 and both apply to any test that shells
    out.** `lib/tests/unbounded-exec.test.mjs` requires a `timeout` on every exec-family
    call — take the value from `test-support/childTimeouts.mjs` (`SMALL_BINARY_TIMEOUT_MS`
    for `git`), because the gate resolves names imported from THAT module and nowhere else.
    `lib/tests/spawn-timeout-budget.test.mjs` then requires that the summed timeouts fit
    inside the enclosing test's own budget, AND that every loop wrapping a spawn has a
    resolvable trip count: `for (const x of arr.filter(...))` is reported as uncheckable,
    which is a finding rather than a pass. Use `for (let i = 0; i < LITERAL; i += 1)` with
    the count pinned by an assertion first, and give a multi-spawn `beforeAll` an explicit
    hook timeout. The reason is worth knowing: `execFileSync` BLOCKS the worker thread, so
    vitest's own `testTimeout` is a timer that cannot fire until the child returns.

16. **A declared output that is absent is a permanent violation, so declare per family.**
    This is the trap `phaseDeclaredIo.mjs`'s own header opens with, and Stage 3 walked
    straight at it: the plan says "add the eight `context/*.md` files", but a run that never
    requested the figma family never writes `figma_metadata_`, and declaring it would
    manufacture a `missing_declared_artifact` on every such run forever. Stage 4 declares
    INPUTS, where the same rule bites through `declared: false` instead — an optional read
    declared as required reports the normal shape of a run as a missing input.

17. **`--reuse-evidence-from` no longer means "no live network in phase 0".** The freshness
    check fetches Jira `fields.updated` and Confluence `version.when` for each carried-forward
    family. It is never fatal — every failure path returns null and degrades to `unknown` —
    but a test that stubs nothing will make two real HTTP calls. `checkReuseFreshness` takes
    an injected `{ credentials, fetchImpl }`; use them.

18. **Stage 3's evidence modules are all pure-plus-thin-edge, and the split is load-bearing
    for testability.** `linkedKeySet` / `linkedKeySetIO`, `evidenceStaleness` /
    `evidenceFreshness`, `rawDiffSplit` / `rawDiffLedger`. If Stage 4 or 5 needs a new one,
    follow the same shape rather than putting a `readFile` in the pure half — the reason
    `rawDiffSplit` can be asserted byte-exactly is that it never touches the disk.

## Next command to run

```bash
npm ci && npx vitest run tests/ lib/ tools/ && npm run ratchet:qpo && npm run ratchet:trace
```

---

## Stage 4 prompt (paste this to start the next session)

> Continue the BCIN-8194 annotation fix plan at
> `plans/2026-07-30-bcin-8194-annotation-fixes.md`. Stages 1, 2 and 3 are done and merged;
> do Stage 4.
>
> **Stage 4 — make the spine's reach visible.** It closes P4a, the operator's annotation
> that `coverage_spine.json` shows up in the trace as touched by one phase when the spine is
> read by the phase-3 risk gate, the fixture feasibility gate, phase 4a/4b prompt
> construction, phase 4c, phase 6 post-validation and phase 7 finalization — 20+ modules.
> Two steps, spelled out in the plan's Stage 4 section.
>
> The short version:
>
> 1. `phaseDeclaredIo.mjs` — declare `coverage_spine.json` as an `in` for every phase that
>    reads it: `phase3`, `phase4a`, `phase4b`, `phase4c`, `phase5a`, `phase6`, `phase7`.
>    **Ground each entry in the reading module** and cite it beside the entry, the way the
>    `DECLARED_INPUTS` comments already do. A declaration that cannot name its read site is
>    the guessed path this module exists to refuse.
> 2. Same treatment for `xf_audit.json` and `objects_to_create.json` — same defect, cheap
>    while you are in there.
>
> **Follow the precedent, do not invent one.** PR #506 did exactly this shape for
> qa-browser-test — 13 of 13 stages declaring inputs, was 1 of 13, each grounded in its own
> read site. Read `docs/handoffs/2026-07-30-declared-inputs-and-report-provenance.md` §1
> first. Stage 3 also built the qa-plan-orchestrator-side worked example you want:
> `scripts/lib/cli/phase1EvidenceOutputs.mjs` is a grounded per-phase declaration table and
> `scripts/test/cli/phaseDeclaredIo.phase1Evidence.test.mjs` is the shape its test takes.
>
> The two verification checks are both AUTO:
>
> - **4.1** — `jq '[.artifacts[] | select(.path|endswith("coverage_spine.json")) | .touched_by|length]'`
>   returns ≥ 8, not 1. Run it against the real 2026-07-28 report, not only a fixture; Stage
>   3's step 1 was verified that way and it is what caught the raw-diff index absence.
> - **4.2** — a test asserting every declaration has a matching import/read site, so the
>   declarations cannot drift into fiction. This is the check that makes step 1's "ground
>   each entry" enforceable rather than a convention.
>
> Two things about declaring INPUTS that Stage 3's output work did not have to face.
> `declared: false` is a different claim from `declared: true` — an OPTIONAL read declared
> as required reports the normal shape of a run as a missing input, which is why
> `phase0_5`'s figma stat is `declared: false` today. And `dedupeByPath` already handles a
> file declared twice, first-declaration-wins with no downgrade, so a spine that is both a
> prerequisite and a per-phase read will not double-count.
>
> Read the "Gotchas & landmines" section of
> `docs/handoffs/2026-07-30-bcin-8194-annotation-fixes.md` before trusting any test result.
> Gotchas 14 and 15 are the two ratchets and the two spawn gates — none of them is covered
> by `npm test`, and all four will stop a push. Gotcha 13 still holds: the subprocess suites
> fail intermittently under full-suite load, a different file each run, and every one of
> them passes in isolation. Confirm in isolation before treating a failure as real.
>
> Run `npm ci` in the worktree first if `node_modules` is empty.
