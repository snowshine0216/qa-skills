# Handoff — the report stamps itself, and the one divergent report is repaired on the record

## Goal

Close §1, §2 and §3 of
[`docs/prompts/run-trace/after-declared-inputs-and-provenance.md`](../prompts/run-trace/after-declared-inputs-and-provenance.md).
§1 was the one that mattered: `0.15.74.0` shipped a provenance label that fired on every report on
disk and separated none of them, because nothing on the ordinary write path stamped `generated_at`.
§2 was a policy question about a committed report that disagreed with its own trace. §3 was a
build-or-declare call on the dashboard page's missing DOM test.

**§4 of that prompt — the stratified-5 backtest — is untouched and is the parent plan's last item.**

## Branch + PR

- Branch: `claude/report-generated-at-stamp`, cut from `origin/main` at `db3c253a`.
- Worktree: `.claude/worktrees/qa-browser-test-trace-analysis-ffc35b` (reused; the predecessor branch
  was already merged, so this is a fresh branch in a preserved worktree).
- VERSION: `0.15.75.0`
- PR: [#509](https://github.com/xuyin_mstr/qa-skills/pull/509) — open, **not merged** (merge only on
  explicit instruction). Five commits: the default stamp, the flag validation, the dashboard banner fix
  plus its jsdom harness, this handoff, and the release bump.
- Pre-push gate: **107 files, 1839 tests** green in one invocation.

## Environment & ports

- Node 22+ via nvm. This worktree has a real `node_modules` directory already.
- Dashboard: **4317 AND 4319 were both taken** by other sessions when this ran. This session used
  `node tools/run-dashboard/server.mjs --port 4331 --main-root /Users/xuyin/Documents/Repository/qa-skills`.
  `server.mjs` prints `Port <n> is already in use` and exits, so read the log rather than concluding a
  page change did not land.
- Hook / CI scope: `npx vitest run lib/tests/ lib/run-trace/tests/ test-support/tests/ tools/run-dashboard/tests/`
- Ratchets: `npm run ratchet:qpo`, `npm run ratchet:qbt`, `npm run ratchet:trace` — all three green.

## Done (with evidence)

- [x] **§1 — `generateRunReport` defaults `generated_at` to the real clock at the write boundary.**
  `lib/run-trace/reportIo.mjs`, one line plus its reasoning; `--generated-at` stays the override. The
  clock read is legal there because that module is the I/O layer, and the reducer it calls stays inside
  the purity gate.
  Evidence, end to end on a real run rather than a fixture: `runReportCli --run-dir` with **no flags**
  over `20260727T111947Z-b9510658` produced `generated_at: "2026-07-30T02:29:38.177Z"` in both
  `run_report.json` and its durable twin under `runs/`, byte-identical files, and the dashboard moved
  that run from `unknown_provenance` to `on_disk`.
- [x] **`||`, not a default parameter value — and that is load-bearing.** Both `runReportCli`s pass
  `options.generatedAt || null`, and `null` does not trigger a default parameter, so a defaulted
  signature would have stamped nothing for the only two callers that write reports. Pinned by
  `stamps an explicit null the same way, because that is what the CLIs pass`.
- [x] **The status consequence, measured — and it is the OPPOSITE of what the prompt predicted.** The
  prompt warned `in_progress` could become `stale`. In fact `classifyRunStatus` returns **`abandoned`**
  for a null `now` (`nowMs === null → 'abandoned'`; the age of a quiet trace tail is unbounded, not
  zero), and `abandoned` **is** gate-evaluable. So before this change an unstamped report of a run that
  was live seconds ago recorded `abandoned` and reported its open stages as violations — the exact
  false alarm the six-hour staleness window exists to prevent. Two new tests pin both sides: a run
  last active 30 s ago now reads `in_progress` / `not_yet_evaluated`; one last active a week ago still
  reads `abandoned`.
- [x] **No retro-fill.** The three other unstamped reports on disk are still unstamped, verified after
  the change. Stamping them with today's clock would manufacture exactly the evidence the provenance
  check looks for.
- [x] **§2 — diagnosed FIRST, and the diagnosis changed the answer.** The prompt's decision rule was
  "if the duplicate came from a reducer version since fixed, the file is simply old and option 1 is
  enough". It did:
  - `trace.jsonl` legitimately declares the output **twice** — phase5a::1 was dispatched twice, with
    `io/out` records for `phase5a_review_output_r1.md` at `13:41:26.551Z` and `14:04:18.590Z`.
  - The reducer of the day emitted one violation per declaring record, because `traceEvidence`
    collected `declaredOut` as a plain array.
  - Commit `a3210a61` (`fix(run-trace): supersede a declared output's absence with its later
    presence`, VERSION `0.15.67.0`, authored 2026-07-29 16:16 +0800) made it a `Map` keyed by
    `(stage::attempt, path)`. The file's mtime was 2026-07-29 **09:43** — before the fix.
  - Every other comparable field already agreed: schema `1` both sides, verdict `fail` both sides,
    status `abandoned` both sides. The duplicate row was the whole divergence.
- [x] **§2 repaired by option 3 — annotation first, then re-run.** `POST /api/annotate` recorded an
  `error` annotation against the run carrying the divergence, its cause, the commit that fixed the
  reducer, and what the repair was; then `runReportCli` re-ran and let the reducer win.
  Evidence — before: `source: unknown_provenance`, `stamped: false`, `agrees: false`, differences
  `completeness.violations committed=2 recomputed=1`. After: `source: on_disk`, `stamped: true`,
  `agrees: true`, `differences: []`. The annotation reads back from
  `node lib/run-trace/cli/runTrace.mjs annotations --skill qa-plan-orchestrator --feature BCIN-8194 --run-id 20260727T111947Z-b9510658`.
  No repair route was added to the dashboard.
- [x] **The original count was wrong: ONE report diverged, not two.** Measured all five with the
  dashboard's own registry and reducer. Four were unstamped and one of those diverged; the fifth
  (`qa-browser-test/.../20260728T100433Z-e4466533`) was already stamped by another session. `TODOS.md`
  and `tools/run-dashboard/README.md` now say one.
- [x] **§3 — built the harness rather than declaring the gap.**
  `tools/run-dashboard/tests/dashboardPage.test.mjs` loads the real page in jsdom
  (`runScripts: 'dangerously'` — the functions the browser gets, not a copied fragment) and calls
  `provenanceBanner` and `headlineCallout` with fixture view models. 13 tests. `jsdom` was already a
  devDependency; nothing new was added.
- [x] **The harness catches the bug it was built for — verified by reintroducing it.** Rendering the
  differences back into `dl.kv` fails two tests (`does not render the differences into a definition
  list`, `gives every difference its own row…`); reverting turns them green. No screenshot-diff tool
  was reached for.
- [x] **The harness found an untested corner on its first run.** A **stamped** report whose comparison
  was merely **declined** renders no banner at all. That is correct — a warning that fires on the
  passage of time is one readers dismiss — and nothing pinned it. The initial test asserted the wrong
  thing; the page was right. Both cases are now pinned separately.
- [x] **Pre-landing review found one real masking bug, and it was fixed before landing.** Three
  reviewers ran over the diff. The finding: `provenanceBanner`'s silence guard was
  `stamped && !disagrees`, so a STAMPED report whose comparison was DECLINED rendered nothing — and the
  default stamp is what makes that reachable, because a mid-flight report now honestly records
  `in_progress / not_yet_evaluated / 0` and a later reduction of the dead run says
  `abandoned / fail / N`, which declines the comparison on differing status. Reproduced against the real
  reducers: committed `not_yet_evaluated / 0` versus recomputed `fail / 1 missing_declared_artifact`,
  banner `null`. The guard now requires `comparable` too, with a third lead naming the completeness
  gate. **A test I had written 20 minutes earlier pinned the old silence as correct** — that test was
  wrong and is now inverted, with the reproduction in its comment.
- [x] **`--generated-at` validation, flagged by all three reviewers independently.** Unvalidated, the
  raw string reached `generated_at`, `isStamped` accepted it, and the dashboard reported origin
  ESTABLISHED while `classifyRunStatus` got an unparseable `now` and answered `abandoned` — a typo
  fabricating both provenance and status. Both CLIs now reject it in `parseArgs` as a usage error
  (exit 2). Red in both suites first, then green.
- [x] **Three stale claims the change itself invalidated, corrected.** `server.mjs`'s precedence comment
  still said the writers only stamp with the flag; `reportProvenance.test.mjs` called a null stamp
  "positive evidence the file did not come from `generateRunReport`", which was an overstatement in
  exactly the direction `0.15.74.0`'s follow-up had already corrected once.
- [x] **Two vacuous assertions in the new jsdom test, tightened.** `toContain('1')` was satisfied by the
  fixture's own `…@phase5a::1` text whether the recomputed value rendered or not — it now reads each
  value off its own node. `not.toMatch(/hand-edited(?!”)/)` could only fail on a change of quote style —
  it now asserts the corrective phrasing is present instead.
- [x] **Suites green in the declared scope**, run in slices under 7–13 foreign vitest processes:
  `lib/run-trace/tests/` 46 files / 924 tests · `tools/run-dashboard/tests/` + `test-support/tests/`
  29 files / 468 tests · `lib/tests/` 32 files / 446 tests. Both `runReportCli` suites: 28 tests.
  A single combined invocation of all four scopes **died at exit 144** under 37 foreign vitest
  processes — the documented death-under-load, not a regression. Slice it.

## Remaining (ordered)

- [ ] **§4 of the prompt — the stratified-5 BACKTEST.** Prompt:
  [`../prompts/run-trace/backtest-stratified-5.md`](../prompts/run-trace/backtest-stratified-5.md).
  ~10 h across ~6 supervised sittings; the pipeline halts at every `SPAWN_MANIFEST`, so this is a
  session you sit with, not a job you queue. `BCIN-8171` run `20260729T032131Z-ea228563` is on disk and
  `in_progress` — look at it in the dashboard before deciding to resume or restart. **Runs it produces
  will now be stamped**, which is what §1 was sequenced before it for.
- [x] ~~**`qa-browser-test` has no entry in `tools/run-dashboard/skillRegistry.mjs`**~~ — measured here
  (`pipeline=0` for the one qbt report on disk) and **fixed on `main` by `3fc93748` while this branch
  was in review**, which also registered its `events.jsonl` cost channel. Nothing left to do; noted so
  the finding is not re-derived.
- [ ] **Three findings from this branch's own review are open, in `TODOS.md`**: a negative run age
  reading as `in_progress` under clock skew (the fix is a status-semantics choice, not a line of code), a
  stood-down completeness verdict reaching the DURABLE record where nothing warns that tier, and
  `writeJson` being non-atomic so a torn twin is observable now that every write is unique.

## Deviations

- **The prompt's §1 warning 1 was factually backwards** and the tests say so: a null `now` classifies
  as `abandoned`, not `in_progress`, so the change moves live runs OUT of the gate rather than into a
  staler verdict. The direction is still correct and it is still a behaviour change, but the PR body
  and `TODOS.md` describe what actually happens.
- **§2 took option 3, and the prompt's own escape hatch licensed option 1.** The diagnosis proved the
  file was merely old, which is the condition under which the prompt says option 1 suffices. Option 3
  was still taken because the diagnosis is the expensive part and it was already done — the annotation
  costs minutes once you have it, and it stops the next reader re-deriving `a3210a61` from mtimes.
- **§3 was built, not declared.** The prompt said either was defensible provided the gap is declared.
  The spike showed `window.provenanceBanner` is directly callable with no bundling and no fetch stub,
  so the cost was far below the estimate. `TODOS.md` still declares what the harness does NOT do: it
  is not a pixel test, and a CSS-only regression is still found by looking.

## Gotchas & landmines

- **`output/` and `runs/` are a SHARED store other sessions write to.** The stamped/unstamped split
  changed twice while this prompt was being written. Re-measure before quoting a number.
- **The shell working directory silently resets to the main checkout** — it did so once here, right
  after reading `layout.mjs`. Use absolute paths and `git -C <worktree>`; check
  `git -C <worktree> status` after the FIRST edit.
- **Do not put `new Date()` in `lib/run-trace/dashboard/*` or anything `report.mjs` imports** —
  transitively inside the purity gate. `reportIo.mjs` is outside it, which is the entire reason §1's
  fix goes there.
- **A combined 4-scope vitest run is not a trustworthy signal.** `ps aux | grep "[v]itest" | wc -l`
  first; run narrow targets with `--no-file-parallelism`.
- **The pre-push hook is the real gate.** `npm run hooks:install` once per machine. Never
  `--no-verify`.

## Next command to run

```bash
npx vitest run lib/run-trace/tests/ --no-file-parallelism
```
