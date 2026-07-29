# After S11 §1 — the trigger that cannot fire, the ratchet, the eval case, the backtest

**Model: Opus for §1, which is a policy question with no code in it and decides whether the trace
ratchet is worth writing at all. §3 and §4 are well-specified enough for Sonnet. §5, the BACKTEST, is
supervised and is not a session you queue.**

---

S11 §1 is merged ([PR #496](https://github.com/xuyin_mstr/qa-skills/pull/496), VERSION `0.15.71.0`).
It answered the plan's question — *where do tests run* — and then discovered the answer does not
execute. That discovery is §1 of this file and it outranks everything else here.

Predecessor: [`s11-and-backtest.md`](s11-and-backtest.md). Its §1 is done; its §2, §3 and BACKTEST
are carried forward below with what #496 learned folded in. **Two of its statements are wrong and are
corrected here — do not work from that file's §1 table without reading §2 below.**

Unrelated and also open: [`../../handoffs/2026-07-30-next-prompts.md`](../../handoffs/2026-07-30-next-prompts.md),
six prompts on spawn-timeout budgets from a different session. No overlap with this file except that
both touch `test-support/`.

## Read first

- [`plans/2026-07-26-run-trace-observability.md`](../../../plans/2026-07-26-run-trace-observability.md)
  § *S11* — now carries the §1 decision inline as a block quote, including why it is dormant.
- [`.github/workflows/tests.yml`](../../../.github/workflows/tests.yml) — 30 lines of header
  explaining the scope. The header is the argument; the YAML is the easy part.
- [`drafts/inbox.md`](../../../drafts/inbox.md), last entry — the enterprise-policy finding and the
  one API call that tells the truth about it.

## Work location

Cut a worktree from `origin/main`. A fresh worktree has no `node_modules` and every suite fails
without it:

```bash
ln -s /Users/xuyin/Documents/Repository/qa-skills/node_modules node_modules
```

Node 22+ via nvm. Use `git -C <worktree>` and absolute paths for **every** command — the shell
working directory silently resets to the main checkout.

---

## §1 — Actions is disabled by enterprise policy, so nothing still runs the tests

**This is the live problem. S11 §1 shipped a correct workflow that GitHub will not execute.**

```bash
gh api repos/xuyin_mstr/qa-skills/actions/permissions      # {"enabled":false,...}
```

`xuyin_mstr` is an Enterprise Managed User (`gh api user` → `plan: null`, every org `mstr-*`), and
MicroStrategy's enterprise has Actions off. **Repo-admin cannot override it**, and the failure is
silent in every direction you would normally check:

- `gh workflow list` shows `Release` as **`active`**, which reads as "this runs".
- `PUT /actions/permissions -F enabled=true` returns **`204 No Content`** — a success — and the value
  reads straight back as `false`.
- `repos/…` reports `permissions.admin: true`, so nothing tells you that you lack the authority.
- The ~114 runs in `gh run list` are all `dynamic/copilot-*` agents on a different path. They are not
  evidence that Actions works.

There is also **no `v*` tag** (`git tag --list 'v*' | wc -l` → 0), so `release.yml` has never
executed for two independent reasons rather than one.

**So the repo still has ~15,000 tests and nothing that runs them.** #496 changed what is *configured*,
not what happens.

**The decision, and it is not a coding task:**

| Path | What it costs | What it gets |
|---|---|---|
| Get an enterprise admin to enable Actions | one request to whoever owns the MicroStrategy GitHub Enterprise; unknown latency, possibly a no | `tests.yml` starts working with zero code change — it is already correct and merged |
| Install a git pre-push hook | ~an hour; needs `core.hooksPath` set per machine | the only thing that can run tests automatically **today**; `--no-verify` bypasses it silently |
| Accept that nothing runs | free | S11 §2's ratchet is a check nobody runs, which is the exact thing S11 §1 existed to prevent |

**Recommendation: ask for the enterprise change first, because it is one message and it makes the
merged work live.** If the answer is no or slow, install the hook — its "weakest of three" ranking
came from a comparison where the other two could execute, and that comparison no longer holds. State
in the PR that `--no-verify` bypasses it silently; that weakness does not go away by being the last
option standing.

**Do NOT** write the trace ratchet (§3 below) before this is settled. That ordering was the whole
point of S11 §1 and it is still the point.

**Verify:** whichever path you take, the evidence is the same shape — break something real, show it
caught, restore it, show it green. `gh pr checks` reporting a passing run, or the hook refusing a
push. Not a description of what would happen.

## §2 — The scope that exists, and a correction to how it was chosen

The merged job runs four directories. Re-measured repeatedly on an idle host:

| Directory | Files | Tests | Wall clock |
|---|---|---|---|
| `lib/tests/` | 31 | 389 | ~3 s |
| `lib/run-trace/tests/` + `tools/run-dashboard/tests/` | 46 | 898 | ~15 s |
| `test-support/tests/` | 22 | 323 | ~34 s |
| **combined** | **100** | **1644** | **~11–30 s** |

**`test-support/tests/` is in scope specifically so §3's trace-ratchet gate lands somewhere that
runs.** Put the gate test there. A gate in a directory outside this list is invisible.

**The correction.** [`s11-and-backtest.md`](s11-and-backtest.md) §1 concluded that flakiness is a
property of spawning subprocesses, and therefore *"the selector that actually holds is suites that do
not shell out"*, naming `lib/run-trace/tests/ tools/run-dashboard/tests/` as that set. **It is not
that set.** Six files in it shell out:

```
lib/run-trace/tests/{repoFacts,stampProvenance,paths,tracePurity,resolveRunDirCli}.test.mjs
tools/run-dashboard/tests/server.test.mjs
```

and `resolveRunDirCli` is one of the two suites that same table recorded flaking under the wider
`lib/ tools/` scope. The set is stable for a **different reason than the one given**: ~30 s of work
does not saturate an idle runner, and `test-support/spawnResilient.mjs` retries precisely the two
events that yield no exit status (external signal, own timeout) while never retrying a child that ran
and exited non-zero.

**The rule that survives is duller: widen only against a repeated measurement, never against a
directory name.** `lib/ tools/` as a whole is NOT stable — `lib/strategy-test/tests/findingsSync`
flakes there.

## §3 — The trace ratchet (plan S11 §2), once §1 gives it a trigger

**What it must assert:** every `dispatchPhase` branch and every spawn site emits a trace record. The
record set is **six** kinds — `stage, step, io, llm, gate, invocation` — and `invocation` is emitted
from `beginPhaseTrace` / `beginStageTrace`, so a new dispatch branch that skips the trace bracket
loses parameters as well as lifecycle.

**Infrastructure already exists.** `test-support/qpo-ratchet/` is a full AST-based ratchet with
`--scope qpo | qbt`, a baseline, pruning, and a gate test per scope. A `trace` scope is a third entry
in `scopes.mjs`, not a new tool. Read `qbt-ratchet/baseline.json` and
`test-support/tests/qbtRatchetGate.test.mjs` for the shape.

**Know what `--update` will and will not do**, because #496 hit this: it only **prunes now-compliant
entries**, and it exits 1 **writing nothing** when the tree has grown. Accepting growth is
deliberately not reachable by running a command — it requires hand-editing `baseline.json`, which is
how the tool forces the loosening to show up in a diff.

**Verify:** the ratchet **demonstrably fails when a trace call is removed** — delete one `appendTrace`
call, show it red, restore it, show it green. That specific demonstration is the plan's own wording
and is the only evidence the ratchet works.

## §4 — One eval-harness case (plan S11 §3), and a correction worth carrying

**`lib/eval-harness/` exists and is substantial.** Four handoffs recorded blind spot 8 as *"no
`lib/eval-harness` consumer exists"*, which reads as "the harness does not exist". It does:

```bash
ls lib/eval-harness/                    # judge, metrics, gates, guardrails, runCase,
                                        # runBatch, reporter, cost, adapter, schema — each tested
grep -rl 'annotation\|run-trace\|run_report\|trace.jsonl' lib/eval-harness/    # nothing
```

What is missing is **wiring**. Outside its own directory the only files mentioning it are docs, plans
and the CHANGELOG — no production code imports it.

The plan asks for one case: **retrieval self-citation** (S10 finding #8). Two things make it cheaper
than when it was written — the `invocation` record carries the resolved parameters a phase ran with,
and the annotation log carries an operator's verdict in a closed `note | error | blocker` vocabulary,
which is labelled data a judge can score against.

**Do NOT** wire annotations into the harness's gates on this pass. One case, scored, reported. Whether
a run should fail because someone annotated it is a policy decision nobody has made, and answering it
silently inside an eval case is the wrong place to make it.

## §5 — BACKTEST, the stratified 5

Re-run five features chosen for variance across feature type (parity-port / new-surface /
enhancement) and size (37–190 scenarios). Candidates: `BCIN-8171`, `BCIN-8038`, `BCVE-8234`,
`BCED-4819`, `BCIN-8337`.

`qa-plan-orchestrator/BCIN-8171` run `20260729T032131Z-ea228563` is on disk, `in_progress`, paused at
phase 2.5, resumable. Look at it in the dashboard before deciding whether to resume or restart.

Three things help:

1. **`--request-file` exists.** Pass the operator's verbatim request on every run. Behavioural
   consequence: with a prompt present, `parseRawRequestText` seeds `seed_confluence_url` and
   `supporting_issue_keys` from it, so **either pass it on all five or none** — mixing stratifies the
   cohort on the instrumentation instead of on the feature.
2. **`--reuse-evidence-from` exists** and is what the backtest wants: re-fetching measures the
   fetchers rather than the pipeline. GitHub change impact, sibling retrieval and wiki retrieval are
   always re-run.
3. **The dashboard aggregates by feature key**, so each backtest feature is one row carrying both its
   plan run and any browser run against it.

**Cost:** ~10 h across 6 supervised sessions including the pilot already done. The pipeline halts at
every `SPAWN_MANIFEST` waiting for a dispatch. This is a session you sit with, not a job you queue.

**Verify:** five runs finalized at ONE version with `version_drifted: false` · all five admitted to
the metrics population (`runTrace.mjs index`) · the cohort key is shared — if it is not, the runs
spanned a VERSION bump and the cohort is not a cohort · screenshot the L0 board filtered to the five.

**Watch the VERSION churn.** `main` took **7 commits during the ~1 h of #496**, two of them VERSION
bumps. A five-run cohort at one version is a real constraint on a tree moving this fast — check
`VERSION` between runs, not only at the end.

## Landmines that have cost real time

- **`main` moves several times a day and another session works in the main checkout.** Do not commit
  there, do not reset it. Expect `VERSION` and `CHANGELOG.md` conflicts and rebump past whatever
  version they took — #496 bumped twice for this reason.
- **`main` can be red when you arrive, and it was.** #491 grew two qa-browser-test modules past their
  qbt baseline and merged, so `qbtRatchetGate.test.mjs` failed on pristine `origin/main`. Before
  blaming your branch, prove it against a **detached worktree at your branch point**, never
  `git stash`:
  ```bash
  git worktree add --detach /tmp/main-check origin/main
  ln -sfn /Users/xuyin/Documents/Repository/qa-skills/node_modules /tmp/main-check/node_modules
  ```
- **Known-red on main:** `runPhase2_5` matching-digest, `featureKeyedBacklink`, and `run.help` in
  qa-plan-orchestrator / qa-plan-gap-miner — all outside the CI scope, none diagnosed.
- **Touching any `skills/qa-browser-test/` file can make a qbt baseline entry compliant**, failing
  `qbtRatchetGate.test.mjs` with *"baseline.json has already-compliant entries"*. The fix is what its
  own message prints: `npm run ratchet:qbt -- --update`.
- **`skills/qa-browser-test/SKILL.md` has a 620-line ratchet** and is at the ceiling. Adding
  documentation there means finding a line to give back.
- **The Edit/Write tools convert a typed `` \u0000 `` escape into a literal NUL byte**, which
  `lib/tests/source-hygiene.test.mjs` rejects. This has now fired **three times**. Build such strings
  programmatically (`String.fromCharCode(92) + "u0000"`) instead of typing them.
- **`lib/run-trace/dashboard/viewModel.mjs` is inside the purity gate**, transitively — no `node:fs`,
  `process.env`, `Date.now()` or `new Date()` in it or anything it imports. It is also **where main
  conflicts**; resolve by keeping both sides rather than taking one.
- **`package.json` no longer carries a `version`** (removed in #491; `VERSION` is the single source,
  pinned by `lib/tests/versionSingleSource.test.mjs`). `npm ci` is unaffected — verified — but do not
  "helpfully" restore the field.
- **`knowledge/raw/.gitignore` is `*`** — anything collected there is untracked and dies with a
  worktree. Rescue with `rsync -a --ignore-existing` before removing one.

## A technique worth reusing

To prove a test scope actually catches things, plant a **pure logic** regression in production source
rather than breaking a test or introducing a syntax error — a valid-but-wrong identifier crashes at
import and proves only that the file loads. #496 used `isGateEvaluable`'s
`status !== IN_PROGRESS` → `status !== 'abandoned'`: one line, still valid, and it lit up 6 tests
across 4 files at exit 1, green again at 1644 passed after revert. That is what "demonstrably fires"
looks like written down.

## Ship

End with `/ship`.
