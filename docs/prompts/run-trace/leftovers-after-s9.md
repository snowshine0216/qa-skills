# Leftovers after S9-minimal — what the dashboard found, and what the plan still owes

**Model: Opus for §1, which is a correctness fix to a gate everything else reads. §2 and §3 are
well-specified enough for Sonnet. §4 is supervised and is not a session you queue.**

---

S9-minimal is merged ([PR #486](https://github.com/xuyin_mstr/qa-skills/pull/486), VERSION
`0.15.67.0`). Start it and look at BCIN-8194 before doing anything below — every claim here is
visible on screen:

```bash
node tools/run-dashboard/server.mjs
```

<http://127.0.0.1:4317/#qa-plan-orchestrator/BCIN-8194/20260728T034041Z-020d2b9d>

## Read first

- [`plans/2026-07-26-run-trace-observability.md`](../../../plans/2026-07-26-run-trace-observability.md)
  revision 3 — the parent plan. S0–S7, S10, the PILOT and S9-minimal are done.
- [`TODOS.md`](../../../tasks/TODOS.md) § *S9-minimal dashboard — surfaced, deliberately not fixed* — items
  1–4 below, with the root causes already located.
- [`tools/run-dashboard/README.md`](../../../tools/run-dashboard/README.md) — how the viewer reads a
  phase row, and why it keeps three tallies apart.

## Work location

Cut a worktree from `origin/main`. A fresh worktree has no `node_modules` and every suite fails
without it:

```bash
ln -s /Users/xuyin/Documents/Repository/qa-skills/node_modules node_modules
```

Node 22+ via nvm. Use `git -C <worktree>` and absolute paths for **every** command — the shell working
directory silently resets to the main checkout, and a `cat >>` or `git add -A` then lands in the wrong
tree.

---

## §1 — The completeness gate has a false positive, and it is on the flagship run

**This is the one that matters.** BCIN-8194's instrumented pilot reports `completeness: fail` with 4
violations. All four are wrong, so the pilot's headline verdict is wrong, and every reading taken off
that run inherits it.

**Root cause, already located — do not re-derive it.**
`lib/run-trace/completenessChecks.mjs:58` pushes onto `declaredOut` for **every** io record whose
`present === false`. Line 66 filters only relocations. Nothing supersedes an earlier `present: false`
with a later `present: true` for the same path.

The pilot's trace carries **6** io records for `qa_plan_final.md`, all `phase7::1 dir=out
declared=true`:

| ts | present |
|---|---|
| 10:06:26.986Z | `false` |
| 10:08:26.324Z | `false` |
| 10:10:21.136Z | `false` |
| 10:11:01.123Z | `false` |
| 10:27:10.291Z | **`true`** |
| 11:45:04.866Z | **`true`** |

Four failed promotion rounds, then the file was written. The gate reports the four and ignores the
two. The file is on disk today with `sha256 d337af98…`, which the dashboard's L3 confirms against the
report's own recorded sha.

**The fix's shape is argued in the file's own headers**, which is why this is a correction and not a
redesign:

- `traceEvidence` on the `relocated` set: *"Collected across the whole trace rather than checked
  inline, because the relocation record may be written after the declaration it supersedes."* Exactly
  the same is true of a later `present: true`.
- `endedKeys`: *"Before a stage ends, 'the declared output is missing' is not yet a fact about the
  run — it is just where the pipeline currently is."* That scoping catches the stage-never-ended case
  and misses the attempt-retried-and-succeeded case.

Fold `declaredOut` per `(key, path)` and keep the **last** record's presence.

**Verify:**
- a unit test with `[present:false, present:false, present:true]` for one path → **0** violations, and
  one with a trailing `present:false` → **1**, not 3
- re-generate the pilot's report and show `completeness.verdict` before and after
- the dashboard's phase7 row goes from `4 outstanding` to `0`, and the run headline from `fail` to
  `pass` — **screenshot it**
- `npx vitest run lib/run-trace/tests/` green

**Do not** widen this into "re-evaluate every violation type." The other types have no retry
semantics; this one does.

## §2 — phase7 rethrows a bare `SyntaxError` with no file, no code, no next action

`errors.failed_stages` on the pilot ends with a naked `SyntaxError: Unexpected end of JSON input` at
`2026-07-28T10:27:10.290Z`. Every other halt in that run names a path and a `NEXT_ACTION`.

**What the trace says:** an llm `dispatched` at `10:25:55.710`, the stage re-opening at `10:27:10.267`
(a `--resume`), failing 23 ms later. Every `*.json` in the run dir parses today, so the file was empty
or truncated only at that instant — the resume path read the classifier's output before the dispatch
had produced it.

This is the same class as the `assertScenarioResultShape` fix already shipped for qa-browser-test's
report builders (v0.15.66.0, in `CHANGELOG.md`): `JSON.parse` on a file whose absence or truncation is
a supported state, throwing at a call site that cannot say which file it came from. Reuse that shape —
name the file, the field and both types, carry a code.

**Verify:** point the phase-7 resume at an empty and at a truncated JSON file; both must fail with the
filename and a code, not a bare `SyntaxError`. Show both messages.

## §3 — Two guards worth one commit, and no more

Both were raised by the S9 adversarial review and are unreachable today. Fix them only if you are
already in the file:

- **A hand-edited `run_report.json` is served verbatim with no schema check.** Out-of-order or
  duplicate attempt numbers produce a garbled recovery label (*"…on attempt 2, 0 on attempt 2"*).
  Unreachable from any run the pipeline writes, because `attemptsFromCost` sorts and de-dupes.
- **`buildL0` throws on `{features: <non-array>}`.** Unreachable: `buildCrossRunIndex` always yields
  an array. Worth a guard only if the view model gains a second caller.

**Do not** turn §3 into a validation layer. Two guards and their tests.

## §4 — The stratified-5 backtest, which S9 deferred

The parent plan's BACKTEST: re-run five features chosen for variance across feature type
(parity-port / new-surface / enhancement) and size (37–190 scenarios) to establish the zero-point
cohort at one known version. Candidates: `BCIN-8171`, `BCIN-8038`, `BCVE-8234`, `BCED-4819`,
`BCIN-8337`. ~10 h across supervised sessions — the pipeline halts at every `SPAWN_MANIFEST` waiting
for a dispatch, so this is a session you sit with.

**Nothing was discarded by the reorder.** `qa-plan-orchestrator/BCIN-8171` run
`20260729T032131Z-ea228563` is on disk, `in_progress`, paused at phase 2.5, and resumable. The
dashboard renders it correctly today — `not_yet_evaluated`, 0 violations, its report recomputed in
memory because no committed one exists yet. Look at it before deciding whether to resume or restart.

**Do §1 first.** The backtest establishes a baseline; establishing it against a gate with a known
false positive means re-reading every number afterwards.

## §5 — S8 (annotations) stays unbuilt, and that is the decision

The parent plan's S9 included `POST /api/annotate`; S9-minimal cut it (plan decision 2). Blind spot 8
is the plan's own gate: *annotations are only worth building if something consumes them*, and no
`lib/eval-harness` consumer exists across five handoffs now. **Do not build S8 because it is the next
unbuilt item on a list.** Build the consumer first, or leave both.

S11 (test + eval sweep, and giving the trace ratchet a trigger) is still open and independent of all
of the above.

## Landmines that have cost real time

- **Known-red on main, NOT yours:** `runPhase2_5` matching-digest and `featureKeyedBacklink` fail
  deterministically; the qa-plan-gap-miner `run.*` and qa-browser-test bash subprocess tests are
  **load-flaky** — the failing set shifts between runs and they pass in isolation (measured 2–4 s
  against a 10 s `spawnSync` timeout). Baseline ≈ 9 files / 14 tests. Prove any suspected regression
  against a **detached worktree at your branch point**, never `git stash`.
- **`lib/run-trace/dashboard/viewModel.mjs` is inside the purity gate.** A `node:fs`, `process.env`,
  `Date.now()` or `new Date()` added to it — or to anything it imports — fails
  `lib/run-trace/tests/tracePurity.test.mjs`. That is deliberate: the reducer runs against live,
  half-written run directories.
- **The Edit/Write tools convert a typed `\u0000` escape into a literal NUL byte**, which
  `lib/tests/source-hygiene.test.mjs` rejects. Build such strings programmatically in a node one-liner
  (`String.fromCharCode(92) + "u0000"`) instead of typing them.
- **`git commit --amend` amends HEAD**, which right after a merge is the MERGE commit, not your
  feature commit. Check `git log --oneline -2` first.
- **Another session works in the main checkout**, and `main` moves several times a day. Do not commit
  there, do not reset it. Expect `VERSION` and `CHANGELOG.md` conflicts and rebump past whatever
  version they took.
- **`knowledge/raw/.gitignore` is `*`** — anything collected there is untracked and dies with a
  worktree. Rescue with `rsync -a --ignore-existing` before removing one.
- **The dashboard's static page has no build step**, so a syntax error in its inline script renders a
  page that loads, styles correctly, and is silently empty below the header. A test parses it
  (`tools/run-dashboard/tests/server.test.mjs`); keep it green rather than eyeballing the page.

## Ship

End with `/ship`.
