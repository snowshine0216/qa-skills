# Leftovers after the gate-blindness pass

**Model: Opus for §1 — it is the same defect the pass just fixed, one file over, and the hard part
is deciding what the row should SAY. §2 and §3 are well-specified enough for Sonnet. §4 is a
decision, not an implementation.**

---

The gate-blindness pass is merged ([PR #491](https://github.com/xuyin_mstr/qa-skills/pull/491),
VERSION `0.15.70.0`): an unreadable `run.json` is now `run.status: unknown` with a
`run_state_unreadable` violation instead of `in_progress` with the whole gate suppressed; `relocated`
is scoped to `(key, path)`; the eight bare read-catches were judged per site; `package.json`'s
`version` field is gone.

Everything below was found **while doing that** and deliberately not folded in — the prompt's own
instruction was not to widen the fix, and each of these is a separate claim.

## Read first

- [`TODOS.md`](../../../tasks/TODOS.md) § *Surfaced by the S9-leftovers pre-landing review* — all four items
  are now `[x]` with what landed; this file is the next layer down.
- [`leftovers-after-dashboard-enhancements.md`](leftovers-after-dashboard-enhancements.md) — **still
  open and larger than anything here.** Its §1 (qa-browser-test's declared inputs) and §2 (a committed
  `run_report.json` that disagrees with its own trace) are untouched by the gate-blindness pass. Do
  those first unless something below is blocking you.
- [`lib/run-trace/reportIo.mjs`](../../../lib/run-trace/reportIo.mjs) `readRunJson` — the shape §1
  should copy: ENOENT is absence, everything else is a fact about this run, and the reason travels.

## Work location

Cut a worktree from `origin/main`. A fresh worktree has no `node_modules` and every suite fails
without it:

```bash
ln -s /Users/xuyin/Documents/Repository/qa-skills/node_modules node_modules
```

Node 22+ via nvm. Use `git -C <worktree>` and absolute paths for **every** command — the shell
working directory silently resets to the main checkout.

---

## §1 — `readDurable` is the same defect one file over, and it is the one the L0 board reads

[`lib/run-trace/indexIo.mjs`](../../../lib/run-trace/indexIo.mjs) —

```js
function readDurable(mainRoot, skill, feature, runId) {
  let raw
  try {
    raw = readFileSync(durableRecordFor(mainRoot, skill, feature, runId), 'utf8')
  } catch {
    return { record: null, reason: NO_DURABLE_RECORD }   // <-- ENOENT *and* EACCES *and* EISDIR
  }
  try {
    const parsed = JSON.parse(raw)                        // <-- raw parse, no attribution
    ...
  } catch {
    return { record: null, reason: UNREADABLE_DURABLE_RECORD }   // <-- no reason
  }
}
```

Two findings, both the shape the gate-blindness pass removed from `run.json`:

- **The first catch collapses absence into unreadability's bucket** — or rather the reverse: a
  `chmod 000` durable record reports `NO_DURABLE_RECORD`, whose text is *"no durable record exists
  for this run; run the report CLI"*. That is **false**, and it sends the operator to regenerate a
  record that is sitting right there. The module's own header three lines above says *"'no record'
  and 'a record that is corrupt' are different findings and only one of them is fixed by running the
  report CLI"* — the code makes exactly that mistake for the permissions case.
- **The second catch names no reason.** `UNREADABLE_DURABLE_RECORD` reaches the L0 board as
  `index_reason` with nothing behind it — a truncated write and a hand-edited array are the same
  sentence.

This matters more than the `run.json` case did in one respect: the durable record is where
`gate_verdict`, `gate_violations` and every metric come from, so a run whose record could not be read
renders `not indexed` on the board with no numbers, and the reason is the only thing distinguishing
"nobody has reduced this run yet" from "somebody could not read the reduction".

**The fix is already written, one file over.** Use `parseJsonNamed` + `describeReadFailure`, split
ENOENT from the rest, and carry the reason into `index_reason` the way `provenance_read_failure` is
carried into the eligibility verdict. `crossRunIndex.mjs` and `viewModel.mjs`'s `admissionOf` are the
two places it has to survive to reach the screen.

**Verify:** three runs — durable record absent / truncated / `chmod 000` — produce three different
`index_reason` strings, and the `chmod` one does **not** say "no durable record exists". Skip the
chmod case if the suite runs as root, as `reportIo.test.mjs` does.

## §2 — two raw `JSON.parse(readFileSync(...))` run.json reads still throw unattributed

- [`lib/run-trace/migrate.mjs:25`](../../../lib/run-trace/migrate.mjs)
- [`skills/qa-plan-gap-miner/scripts/lib/runManifestState.mjs:23`](../../../skills/qa-plan-gap-miner/scripts/lib/runManifestState.mjs)

These are the **lesser** half of the defect and should be judged as such: they THROW rather than
swallow, so nothing goes silent — what is lost is only the path, the byte count and
empty-vs-truncated, which is precisely what `parseJsonNamed` was added to supply. A migration that
dies with a bare `SyntaxError: Unexpected end of JSON input` while walking a tree of run directories
does not say *which* run directory, and that is the whole cost of finding it.

Mechanical: swap `JSON.parse(readFileSync(p, 'utf8'))` for `parseJsonNamed(readFileSync(p, 'utf8'), p)`.
Do **not** add a catch — these are meant to throw.

**Verify:** point `migrate.mjs` at a tree with one truncated `run.json` and assert the error names
that path.

## §3 — `listRuns` swallows its `readdir` error, and only ONE of its three callers compensates

[`lib/run-trace/runRegistry.mjs`](../../../lib/run-trace/runRegistry.mjs)'s `listRuns` answers `[]`
for an unreadable `runs/` directory. `collectIndexRows` already knows and works around it — it probes
`runsRoot` with `listDirs` first and pushes to `walkErrors`, with a comment saying the bare catch
"cannot be changed as a rider here — it is on `resolveDefaultRunDir`'s hot path".

That workaround is correct for the index and covers nothing else. `listFeatureRuns` and
`resolveDefaultRunDir` call the same primitive and get the same `[]`, which reads as "this feature
has no runs" for a directory that could not be opened.

**This is a design decision, not a bug fix, and it is why it is §3 and not §1.** The options are to
give `listRuns` a `{runs, error}` return (and update three callers), or to leave it and document that
the probe is mandatory at every call site. Pick one and say which in the commit. Do not "just add a
throw" — `resolveDefaultRunDir` is on the phase-dispatch hot path and a throw there turns a
degraded read into a dead run.

## §4 — `REPORT_SCHEMA_VERSION` is still 1 after gaining a field

`run.state_read_failure` was added to `run_report.json` without bumping `REPORT_SCHEMA_VERSION`. That
was deliberate and is defensible: the field is additive, every consumer reads it through `orNull`/
`isObject`, and reports written before it exists render identically (`viewModel.mjs` has a test
pinning "absent is not damaged"). Bumping would have invalidated nothing and confused every archived
record.

But the version now means "1" for two different shapes, and the next additive field faces the same
question with no recorded answer. **Decide the rule and write it into
[`report.mjs`](../../../lib/run-trace/report.mjs)'s header**: either the version tracks
breaking changes only (in which case say so, and say what counts as breaking), or additive fields bump
it too (in which case bump it now, to 2, and add the compatibility read). Either is fine; the absence
of a stated rule is the problem.

## Landmines that cost real time in this pass

- **`npx vitest run <fileA> <fileB> <fileC> <fileD>` can answer "No test files found"** while the
  same files run fine one at a time and fine as part of a 14-file list. Reproduced repeatedly on
  vitest 4.1.10 with these four:
  `pipeline/enforceDispatchGate`, `runStageEnsureLanesAuthed`, `runStageTestPlanV2Dispatch`,
  `unit-commit/runStageMarkDispatched`. It reads exactly like "your branch deleted these tests". If a
  multi-file filter returns nothing, re-run the files individually before believing it.
- **The qa-browser-test subprocess suites fail in bulk under concurrent load and the failing SET
  CHANGES between runs.** Measured in this pass: 17 files, then 14, then 4, then 0 — while another
  session ran three concurrent full suites in a sibling worktree. The signature is `status: null`
  with an **empty** stderr (a timed-out `spawnSync`), which the v0.15.66.0 CHANGELOG entry already
  documents. Check `pgrep -f vitest` before diagnosing anything, and re-run alone before touching
  code.
- **A detached baseline worktree under the session scratchpad path made vitest find no tests at all.**
  Put it somewhere plain (`/private/tmp/qa-baseline-wt`) and it works. Also: two worktrees sharing one
  symlinked `node_modules` should not run vitest concurrently — they race on its cache.
- **`main` moved three PRs during this pass** and `tools/run-dashboard/static/dashboard.html` was
  rewritten around feature-key aggregation. Expect real conflicts there, not just in
  `VERSION`/`CHANGELOG.md`. The page has **no build step**, so a conflict resolution that eats a
  closing brace produces a page that loads, styles correctly and is blank below the header — the
  `server.test.mjs` "parses" case is what catches it, and it did.

## Ship

End with `/ship`. Merge only on explicit instruction.
