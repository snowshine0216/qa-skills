# Handoff — BCIN-8194 annotation fixes (Stage 1 done, Stages 2–6 remain)

**Date:** 2026-07-30
**Plan:** [`plans/2026-07-30-bcin-8194-annotation-fixes.md`](../../plans/2026-07-30-bcin-8194-annotation-fixes.md)
**Source finding set:** `output/.annotations/qa-plan-orchestrator/BCIN-8194/20260728T034041Z-020d2b9d.jsonl`
**Run under analysis:** `output/qa-plan-orchestrator/BCIN-8194/runs/20260728T034041Z-020d2b9d`

## Goal

Close every annotation the operator filed against the BCIN-8194 pilot run — 8 rows, 6
distinct targets, 14 individual items that cluster into 7 root causes. The plan stages them
cheapest-and-most-leveraged first. **Stage 1 (dashboard) is complete and merged. Stages 2–6
are untouched.**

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

## Remaining (ordered)

Stages 2–6 of the plan, unchanged. Each is independent of the others except that Stage 6 is
the design-heavy one and should land last.

- [ ] **Stage 2 — phase 0 stops lying about credentials** (P0.a, P0.b, P0."1 error").
      Prompt written out below.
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

## Next command to run

```bash
npm ci && npx vitest run tests/ lib/ tools/
```

---

## Stage 2 prompt (paste this to start the next session)

> Continue the BCIN-8194 annotation fix plan at
> `plans/2026-07-30-bcin-8194-annotation-fixes.md`. Stage 1 is done and merged; do Stage 2.
>
> **Stage 2 — phase 0 stops lying about credentials.** It closes three annotation items on
> the P0 card: `confluence_page_title` skipped as `missing_env`, `jira_feature_summary`
> skipped as `no_summary`, and the operator's "we have 1 error, should surface it".
>
> The diagnosis is already done and grounded — do not re-derive it, verify it and build:
>
> - `skills/qa-plan-orchestrator/scripts/lib/phase0/wikiKnowledgeRetrieval.mjs:100-107` reads
>   `process.env.JIRA_*` directly, and **nothing in the orchestrator loads `.env`**
>   (`lib/env.mjs`'s `loadDotenv` has no caller anywhere under
>   `skills/qa-plan-orchestrator/scripts/lib`). All three arrive `undefined`.
>   `lib/jira/issueSummaryFetcher.mjs:12` then returns `null` on its credential guard — the
>   SAME `null` it returns for a genuinely summary-less issue — and line 113 files that as
>   `no_summary`. The `.env` file has working Jira credentials and BCIN-8194 has a summary;
>   both facts were thrown away. The operator's own hypothesis (that evidence reuse caused
>   it) is wrong.
> - `skills/qa-plan-orchestrator/scripts/lib/phase0/confluenceTitleEnrichment.mjs:95`
>   (`confluenceEnv()`) reads `process.env.CONFLUENCE_*` only. `.env` declares no
>   `CONFLUENCE_*` keys at all. Yet phase 1 read the design page successfully in the same
>   run, because its path goes through `lib/confluence/read-config.mjs:64`
>   (`resolveConfluenceReadConfig`), which falls back to the **confluence CLI profile**.
>   Phase 0 never consults that fallback.
>
> Build, TDD, failing test first:
>
> 1. Add `fetchIssueSummaryOutcome()` to `lib/jira/issueSummaryFetcher.mjs`, returning
>    `{ summary, outcome, reason }` over six terminal states (`ok`, `missing_env`,
>    `http_error`, `fetch_threw`, `no_summary_in_body`, `bad_key`). Model it line-for-line on
>    `skills/qa-plan-orchestrator/scripts/lib/artifact/confluenceTitleFetcher.mjs`, which
>    already solves exactly this problem and whose header explains why. Leave
>    `fetchIssueSummary`'s `Promise<string|null>` signature untouched — it becomes the thin
>    wrapper.
> 2. Have `wikiKnowledgeRetrieval.mjs` consume the outcome and file `missing_env` distinctly
>    from `no_summary`.
> 3. Resolve credentials for BOTH enrichments through `lib/env.mjs`'s `loadDotenv` at the
>    phase-0 I/O edge, and give `confluenceEnv()` the `resolveConfluenceReadConfig`
>    CLI-profile fallback, so phase 0 and phase 1 can no longer disagree about whether
>    Confluence is reachable.
> 4. Move `MISSING_ENV` from `SKIPPED_OUTCOMES` to `FAILED_OUTCOMES`
>    (`confluenceTitleEnrichment.mjs:53`) and classify the new Jira `missing_env` the same
>    way, so both land in `errors_recorded` and colour the phase card. This is the operator's
>    explicit ruling: a preflight skipped for absent credentials IS an error, not a benign
>    skip.
> 5. Update `skills/qa-plan-orchestrator/SKILL.md:694`, which still claims these failures
>    "are silently swallowed".
>
> Verification the operator asked for by name — implement both readings of "validation should
> pass; mock if `.env` absent, raise error", they do not conflict:
>
> - With injected mock credentials, phase 0 records `jira_feature_summary / ok` carrying the
>   real summary string and `confluence_page_title / ok`. Fixture-driven, no network.
> - With credentials absent, both steps record `failed` / `missing_env`, and **the test
>   asserts that failure** — so an unconfigured environment can never produce a silently
>   green phase 0.
> - All six Jira outcomes reachable and distinctly labelled (table test).
> - `errors_recorded` for phase 0 is >= 1 when a `missing_env` fired.
> - One live smoke against real Jira/Confluence with the machine's actual `.env` + CLI
>   profile. This one cannot be automated in CI; run it and report the output.
>
> Do NOT add `CONFLUENCE_*` secrets to `.env` — reuse the existing CLI profile.
>
> Run `npm ci` in the worktree first if `node_modules` is empty, and read the "Gotchas &
> landmines" section of `docs/handoffs/2026-07-30-bcin-8194-annotation-fixes.md` before
> trusting any test result.
