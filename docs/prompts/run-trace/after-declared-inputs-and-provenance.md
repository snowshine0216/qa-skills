# After the declared-inputs and report-provenance pass

**Model: Opus for §1 and §2 — the first is a small write-boundary change whose blast radius is every
report the pipeline will ever write, the second is a policy question with a one-afternoon
implementation behind it. §3 is well-specified enough for Sonnet. §4 is not a session you queue.**

---

Merged at VERSION `0.15.74.0` ([PR #506](https://github.com/xuyin_mstr/qa-skills/pull/506)):
[`leftovers-after-dashboard-enhancements.md`](leftovers-after-dashboard-enhancements.md) **§1, §2 and
§4**. That file's §3 was already delivered by #504. **Only its §5 is left, and it is §4 below.**

Predecessor handoff:
[`../../handoffs/2026-07-30-declared-inputs-and-report-provenance.md`](../../handoffs/2026-07-30-declared-inputs-and-report-provenance.md).

## Read first

- [`tools/run-dashboard/README.md`](../../../tools/run-dashboard/README.md) § *Which report you are
  looking at* — the seven `source` values and what the provenance comparison does and does not prove.
- [`lib/run-trace/dashboard/reportProvenance.mjs`](../../../lib/run-trace/dashboard/reportProvenance.mjs)
  header — states the limitation §1 removes, in the module that has to live with it.
- [`TODOS.md`](../../../tasks/TODOS.md) § *Surfaced by the declared-inputs / report-provenance pass*.

## Work location

Cut a worktree from `origin/main`. A fresh worktree has no `node_modules` and every suite fails
without it:

```bash
ln -s /Users/xuyin/Documents/Repository/qa-skills/node_modules node_modules
```

Node 22+ via nvm. Use `git -C <worktree>` and absolute paths for **every** command — the shell
working directory silently resets to the main checkout, and the last session lost about twenty minutes
to having written its first ten edits into the main checkout without noticing. **Check
`git -C <worktree> status` after your first edit, not after your tenth.**

The dashboard: `node tools/run-dashboard/server.mjs --port 4319`. **4317 usually holds another
session's dashboard, serving that checkout's code** — verifying a page change there measures somebody
else's branch. `server.mjs` prints `Port 4317 is already in use` and exits, so read the log before
concluding your change did not land.

---

## §1 — Nothing stamps `generated_at`, so the provenance label is true of everything and tells you nothing

**This is the one that matters, it is small, and it is upstream of the check that found it.**

`generateRunReport` takes `generatedAt` and writes it into both the committed `run_report.json` and
the durable record. Both callers pass it like this:

```
skills/qa-plan-orchestrator/scripts/lib/trace/runReportCli.mjs:108
skills/qa-browser-test/scripts/lib/trace/runReportCli.mjs:115
    generatedAt: options.generatedAt || null,
```

and `--generated-at` is documented in both as *"Pin the report timestamp and the staleness `now`
(reproducible output)"*. It exists to PIN the clock, not to enable it — so **a report written on the
ordinary path is unstamped by construction**, and all five on disk are:

```bash
find output -name run_report.json | while read f; do printf '%-72s ' "$f"; \
  node -e "console.log(JSON.stringify(require('$PWD/'+process.argv[1]).generated_at))" "$f"; done
```

`0.15.74.0` therefore ships a label that fires on every run and separates none of them. The page says
so out loud rather than implying the files were tampered with, but that honesty is a workaround.

**The fix, and where it goes.** Default the stamp at the WRITING boundary — `generateRunReport` in
[`lib/run-trace/reportIo.mjs:209`](../../../lib/run-trace/reportIo.mjs) — keeping `--generated-at` as
the override. That file is the I/O layer, so a clock read there is legal; the reducer it calls
(`buildRunReport`) is inside the purity gate and must stay clock-free, so **do not** move the default
into it. `lib/run-trace/tests/tracePurity.test.mjs` fails the build if you try, which is the intended
outcome.

**Three things that will bite:**

1. **`generatedAt` is not only a stamp.** `buildRunReport` passes it to `classifyRunStatus` as `now`,
   so defaulting it changes what `status` a report records for a run whose last activity is old —
   `in_progress` can become `stale`, and `checkCompleteness` is only evaluated for an evaluable
   status. Fixtures that assert a verdict while passing no `generatedAt` will move. That is the
   correct direction (a report written now IS being computed now), but it is a behaviour change, not
   a cosmetic one, and it needs to be named in the PR.
2. **Every test that asserts a byte-identical report must keep pinning the clock.** The determinism
   tests exist precisely because the reducer is pure; they should pass `--generated-at` explicitly
   rather than inherit a real clock. Grep for `generatedAt` in `lib/run-trace/tests/` first.
3. **No retro-fill.** The reports already on disk stay unstamped. `0.15.74.0`'s whole point is that
   the tool must not invent provenance it does not have, and a migration that stamped old files with
   today's clock would manufacture exactly the evidence the check looks for.

**Verify:** a fresh `runReportCli` invocation with no flags produces a report whose `generated_at` is
a real ISO timestamp AND whose durable twin carries the same one · the dashboard reports that run as
`on_disk`, not `unknown_provenance` · a run with `--generated-at` still round-trips the pinned value ·
the five existing reports still read `unknown_provenance` · `npx vitest run lib/run-trace/tests/
lib/tests/ test-support/tests/ tools/run-dashboard/tests/` green.

## §2 — Two committed reports disagree with their own trace, and nothing decides what repairs them

`20260727T111947Z-b9510658` lists `missing_declared_artifact@phase5a::1` **twice** where the reducer
produces it once. The dashboard now says so; nothing fixes it, and that is deliberate — the viewer has
one write surface and it writes annotations, outside every run directory, because a tool that edited
what it observes would change the answers by being used.

**The question is not "how do I rewrite the file".** `runReportCli` already rewrites it, and the last
session watched another session do exactly that to a report mid-flight. The question is what SHOULD
happen when a committed report and its trace disagree, and the honest options differ in kind:

| Option | What it costs | What it gets |
|---|---|---|
| Re-run `runReportCli` over the divergent runs and let the reducer win | minutes | the numbers agree; the fact that they ever diverged is destroyed, along with the only evidence of whatever produced the bad file |
| Leave them, and let the dashboard keep reporting the divergence | free | the divergence stays visible and stays confusing; every future reader re-diagnoses it |
| Record the divergence as an annotation against the run, then re-run the CLI | ~an hour | the repair is auditable — the store is append-only, outlives `prune`, and is already the mechanism for "an operator observed this" |

**Recommendation: the third.** It is the only one where the repair leaves a trace, and it needs no new
write surface — `POST /api/annotate` already exists and the `severity` vocabulary already has `error`.
Do NOT add a "repair" route to the dashboard; a control plane is out of scope for that tool by
decision 5 of its own plan, and this is exactly the kind of one-off that grows one.

**Before deciding, find out what wrote the duplicate.** A repair chosen without that is a guess:
`orderViolations` and `artifactViolations` in
[`lib/run-trace/completenessChecks.mjs`](../../../lib/run-trace/completenessChecks.mjs) are where a
double-declared artifact could produce two rows from one fact, and
[`dedupeByPath`](../../../skills/qa-plan-orchestrator/scripts/lib/cli/phaseDeclaredIo.mjs) exists
because declaring one path twice inflates `declared_in`. If the duplicate came from a version of the
declaration table that has since been fixed, the file is simply old and option 1 is enough — and you
will only know that by reading the trace it disagrees with.

**Verify:** whatever you choose, the evidence is a before/after of `GET /api/run/…` showing
`provenance.agrees` flipping, plus the annotation (if you take option 3) readable from
`runTrace.mjs annotations`.

## §3 — The dashboard page has no DOM-level test, and a layout bug proved it

`tools/run-dashboard/static/dashboard.html` is one inline script with no exports. Its tests parse it
through `new Function` and grep it for shapes that must hold — no `innerHTML`, a `hashchange`
listener, `openHash` reached by more than one caller. That is genuinely useful and it caught nothing
about the new provenance banner's LAYOUT: its first version rendered the differences into `dl.kv`,
whose first column is 136px, and the field names are longer than that, so the values landed on top of
the labels. **A screenshot found it. Nothing else could have.**

**Bounded work:** a jsdom harness that loads the page, calls the render functions with fixture view
models, and asserts on `textContent` — not on pixels. The parse test already proves the script
evaluates, so the harness is a fixture problem, not a bundling one.

**Do NOT reach for a screenshot-diff tool.** This repo has a whole skill for image comparison and its
own history of false alarms; a viewer with three states per row does not need a pixel baseline, it
needs somebody to be able to call `provenanceBanner()` in a test.

**Decide honestly whether it is worth it.** The alternative — "visual regressions here are found by
looking" — is defensible for a localhost operator tool, and is what `TODOS.md` records today. If you
take that option, say so in `TODOS.md` and stop; an undeclared gap is the only unacceptable outcome.

## §4 — Still open, unchanged, and the parent plan's last item

**The stratified-5 BACKTEST.** Prompt: [`backtest-stratified-5.md`](backtest-stratified-5.md);
context in [`after-s11-part1.md`](after-s11-part1.md) §5. Five features across feature type and size
to establish the zero-point cohort. `BCIN-8171` run `20260729T032131Z-ea228563` is on disk,
`in_progress`, resumable — look at it in the dashboard before deciding whether to resume or restart.
~10 h across ~6 supervised sittings, because the pipeline halts at every `SPAWN_MANIFEST`. **This is a
session you sit with, not a job you queue.**

One thing `0.15.74.0` changes for it: qa-browser-test stages now declare their inputs, so a browser
run in the cohort renders per-stage inputs the way a plan run has since `0.15.69.0`. If you take the
backtest before §1, every run it produces will be unstamped — which is survivable (the cohort is
keyed on VERSION, not on the stamp) but wastes the chance to have the cohort be the first stamped
data on disk. **§1 is an hour. Do it first.**

## Landmines that have cost real time

- **`skills/qa-browser-test/scripts/lib/trace/stageTrace.mjs` is at exactly 200 lines, which is the
  qbt ratchet's per-module ceiling.** The next edit to it must give a line back first, or
  `npm run ratchet:qbt` fails with `NEW oversized module`. `stageDeclaredIo.mjs` has ~6 lines of room.
  The fix is always to give lines back, never to raise the number.
- **A ratchet's `--update` cannot bank a new violation** — it refuses and writes nothing. Growth has
  to arrive as a hand edit to `baseline.json` so the loosening shows up in a diff. `ratchet:trace`
  needed `--update` in `0.15.74.0` because a new `appendTrace` call made a baseline entry
  *improvable*, which is the pruning direction and is fine.
- **Between 2 and 49 foreign vitest processes run in sibling worktrees.** `ps aux | grep "[v]itest" |
  wc -l` before believing any failure set. One full-suite run died at exit 144 under 43 of them. Use
  `--no-file-parallelism` on a narrow target for a trustworthy signal, and expect
  `skills/qa-browser-test/scripts/test/` (296 files) to exceed a 120 s foreground budget.
- **The pre-push hook is the real gate and it works** — it ran `106 files, 1820 tests` on
  `0.15.74.0`'s push. Install it once per machine with `npm run hooks:install`; without it, pushing
  runs nothing. Never `--no-verify`.
- **`output/` and `runs/` are a SHARED local store other sessions write to.** A report you measured
  ten minutes ago can change under you: `20260728T100433Z-e4466533` went from stamped to unstamped
  mid-session because another session re-ran the report CLI. Re-measure before quoting a number in a
  PR body.
- **The Edit/Write tools convert a typed ``\u0000`` escape into a literal NUL byte**, which
  `lib/tests/source-hygiene.test.mjs` rejects. This has now fired **three times**. Build such strings
  programmatically (`String.fromCharCode(92) + "u0000"`).
- **`lib/run-trace/dashboard/` is inside the purity gate**, transitively — `viewModel.mjs`,
  `annotationDigest.mjs` and now `reportProvenance.mjs`. No `node:fs`, `process.env`, `Date.now()` or
  `new Date()` in them or anything they import. `viewModel.mjs` is also where `main` conflicts;
  resolve by keeping both sides.
- **`main` moves several times a day and another session works in the main checkout.** Do not commit
  there, do not reset it. Expect `VERSION` and `CHANGELOG.md` conflicts and rebump past whatever
  version they took.

## Ship

End with `/ship`. Merge only on explicit instruction.
