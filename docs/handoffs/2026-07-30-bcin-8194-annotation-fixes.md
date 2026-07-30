# Handoff — BCIN-8194 annotation fixes (Stages 1–2 done, Stages 3–6 remain)

**Date:** 2026-07-30
**Plan:** [`plans/2026-07-30-bcin-8194-annotation-fixes.md`](../../plans/2026-07-30-bcin-8194-annotation-fixes.md)
**Source finding set:** `output/.annotations/qa-plan-orchestrator/BCIN-8194/20260728T034041Z-020d2b9d.jsonl`
**Run under analysis:** `output/qa-plan-orchestrator/BCIN-8194/runs/20260728T034041Z-020d2b9d`

## Goal

Close every annotation the operator filed against the BCIN-8194 pilot run — 8 rows, 6
distinct targets, 14 individual items that cluster into 7 root causes. The plan stages them
cheapest-and-most-leveraged first. **Stages 1 (dashboard) and 2 (phase-0 credentials) are
complete. Stages 3–6 are untouched.**

## Branch + PR

- Branch: `claude/qa-plan-orchestrator-fix-cf00f1`
- Worktree: `.claude/worktrees/qa-orchestrator-wiki-phase7-e15f15` — **preserved on operator
  instruction**, not to be removed after merge
- VERSION at time of writing: `0.15.73.0`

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

## Remaining (ordered)

Stages 3–6 of the plan, unchanged. Each is independent of the others except that Stage 6 is
the design-heavy one and should land last.

- [ ] **Stage 3 — evidence fidelity, reach and freshness** (P1.1, P1.2, P1.4; the operator's
      requirements 3 and 5: full linked-key expansion, Jira comment harvesting, raw diffs
      saved and viewable). Stage 1 already added the `.patch` content type this depends on.
- [ ] **Stage 4 — make the spine's reach visible** (P4a). `coverage_spine.json` declared as
      an `in` for every phase that reads it. **Follow the precedent PR #506 set for
      qa-browser-test** (13 of 13 stages declaring inputs, each grounded in its own read site
      — see `docs/handoffs/2026-07-30-declared-inputs-and-report-provenance.md` §1). That
      work covered the other skill only; this stage is its qa-plan-orchestrator counterpart
      and is still open.
- [ ] **Stage 5 — every subagent has a role and a model** (P4b.1, P4b.2), including the
      spawn-time `HALT_AGENT_IDENTITY_UNRESOLVED` assertion.
- [ ] **Stage 6 — the collapse gate asks, and the answer is kept** (P2.5.3).

## Deviations

Two decisions taken during Stage 1 that were not in the approved plan. Both are reversible
and both are recorded in the plan file's Stage 1 section:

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

## Next command to run

```bash
npm ci && npx vitest run tests/ lib/ tools/
```

---

## Stage 3 prompt (paste this to start the next session)

> Continue the BCIN-8194 annotation fix plan at
> `plans/2026-07-30-bcin-8194-annotation-fixes.md`. Stages 1 and 2 are done; do Stage 3.
>
> **Stage 3 — evidence fidelity, reach, and freshness.** It closes P1.1, P1.2 and P1.4, and
> the operator's requirements 3 and 5. Six steps, spelled out in the plan's Stage 3 section
> — read it in full before starting; the raw-diff splitting rules in step 5 are precise and
> deliberate, and the "never truncated" ruling is not negotiable.
>
> The short version:
>
> 1. Declare phase 1's eight `context/*.md` evidence files as phase-1 outputs in
>    `phaseDeclaredIo.mjs`. This is the actual fix for "jira content is sparse" — the card
>    shows summaries today because the evidence is undeclared.
> 2. Confluence fetch protocol: `--format markdown`, plus a reject-and-re-fetch rule for a
>    body matching the text-render signature. Mirror into `skills/confluence/SKILL.md` and
>    append to `drafts/inbox.md`.
> 3. GitHub key expansion: search the FULL key set (feature, children, subtasks, parent
>    chain, every linked defect), read from `jira_related_issues_<KEY>.md` rather than from
>    the agent's memory, and emit a `## Keys Searched` table so coverage is auditable.
> 4. Jira comment harvesting across every linked key, merging PR/commit URLs into the
>    change set. Every harvested change still needs a key link to earn a traceability row.
> 5. Raw diff capture to `context/github_raw_diff_<KEY>/`, never truncated, split at 2 MB on
>    file boundaries (then hunk boundaries), with an index mapping change → patch → row.
>    Stage 1 already added the `.patch` content type the dashboard needs to render these.
> 6. Reuse staleness in `scripts/lib/evidence/evidenceReuseContract.mjs`: compare each
>    reused artifact's recorded fetch date against the live source's `updated` timestamp
>    (Jira `fields.updated`, Confluence `version.when`) and record a `failed` step
>    `evidence_reuse_stale` naming the family, both dates and the delta. Never blocks;
>    `--allow-stale-evidence` silences it. Note this rides on Stage 2's ruling — a
>    `failed` step now counts toward `errors_recorded`, so it will colour the card.
> 7. Re-verify the PR analysis (P1.2) — the plan's verification table says which parts
>    are automated and which need an eyeball.
>
> Read the "Gotchas & landmines" section of
> `docs/handoffs/2026-07-30-bcin-8194-annotation-fixes.md` before trusting any test result.
> Gotcha 13 in particular: the subprocess suites fail intermittently under full-suite load,
> a different file each run, and every one of them passes in isolation. Confirm in isolation
> before treating a failure as real.
>
> Run `npm ci` in the worktree first if `node_modules` is empty.
