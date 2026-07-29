# Plan: separate `failure_kind`'s cause from its propagation directive (#469/#471/#472 + #470/#474/#477/#478)

**Branch:** `claude/bcin-8194-taxonomy` · **Worktree:** `.claude/worktrees/bcin-8194-taxonomy`
**Base:** `main` @ `cef7bc88` (v0.15.66.0)

## Context

`failure_kind` answers two questions with one value: *why did this unit fail* and *what else
must stop*. `FAILURE_KINDS`
([v3ExecutionRuntime.mjs:24](../../skills/qa-browser-test/scripts/lib/coverage-contract/v3ExecutionRuntime.mjs))
is consumed by `propagationEventsForFailure`
([campaignScheduler.mjs:112](../../skills/qa-browser-test/scripts/lib/coverage-contract/campaignScheduler.mjs)),
so the value an executor picks for readability decides the blast radius.

Today's table, and the hole in it:

| kind | propagation |
|---|---|
| `auth` / `environment` / `build_health` | `pauseRun: true` |
| `fixture` | every non-terminal unit sharing the fixture NAME on the same surface |
| `reset` | every campaign sharing contaminated state |
| `product_assertion` (and any unhandled kind — it is the fallthrough) | dependents + non-diagnostic canaries |

Nothing means "this ONE unit/persona/build is unavailable". BCIN-8194 needed it three times
(missing `USR_NoEmailPriv` persona, missing second server build, no mobile client on the host)
and had to record a hand-written `RECLASSIFICATION_NOTE.md` to avoid pausing a healthy run.
`unsupported` and `deferred` are already terminal and non-propagating in `V3_UNIT_STATUSES`
([checkJournal.mjs:107](../../skills/qa-browser-test/scripts/lib/coverage-contract/checkJournal.mjs))
and already excluded from `V3_COMPLETION_BLOCKERS`, but no `result.json` can reach them:
`SCENARIO_RESULT_STATUSES = ['pass','fail','blocked']`
([scenarioStatus.mjs:12](../../skills/qa-browser-test/scripts/lib/scenario-execution/scenarioStatus.mjs)).

### The finding that reframes all three issues

`fixture` and `reset` **do not close out the failed campaign's dependents.** Only
`product_assertion` does (`productFailureEvents`). A `fixture`-failed master therefore leaves
its dependents `pending` forever — they can never satisfy `depsSatisfied` (which requires the
master to be `pass`), they are never runnable, and `pending` IS a completion blocker. That is
already a latent deadlock on `main`, and it is precisely the error #472 reports:
`assertV3RunMayComplete` ([v3CompletionGates.mjs:22](../../skills/qa-browser-test/scripts/lib/coverage-contract/v3CompletionGates.mjs))
throws *"has non-terminal units but none are runnable"*.

So the three issues are one design, not three patches:

- **Propagation is policy** — per-kind blast radius, chosen by the executor.
- **Reachability closure is structure** — kind-independent; a unit whose dependency chain can
  no longer reach `pass` has a determined outcome, not a pending one.

A new non-propagating kind is only safe once closure exists; otherwise "propagates nothing"
means "deadlocks its dependents".

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| How to express "one thing unavailable" | One new `failure_kind` **`unavailable`** (zero lateral events) + open `unsupported` as a legal `result.status`. Status = *can a retry ever help*; `failure_kind` = *blast radius*; `evidence.observed` = the English cause. | A separate `blocking_scope` field orthogonal to `failure_kind` (issue #469 floats both) | Low — additive. A third field would have to be threaded through `normalizedResult`, the schema, and every result-writing contract. |
| Whether an executor may emit `deferred` | **No.** `deferred` is an approved trim — an operator decision via a `directVerbs` verb, not an executor verdict. Only `unsupported` joins the result enum. | Add both to `SCENARIO_RESULT_STATUSES` | Low to add later; hard to walk back — it lets a subagent trim its own assigned work, which the pass-bias guard exists to prevent. |
| Status used by reachability closure | `blocked`, reason `dependency-unreachable` — same status `productFailureEvents` already uses for `master-failed` | `unsupported` (arguably more honest: it truly cannot run) | Low, but `blocked` keeps one story for "closed out by something upstream" and needs no report changes. |
| Where closure runs | Inside `applyFailurePropagation`, one kind-independent pass after the kind's own events | A separate scheduler tick in `runV3Execution` | Medium — moving it later means the journal records closure at a different point in the event stream. |
| #471 surfacing | Journal document gains `order_sensitivity: []` (persisted, greppable, readable by the final report) + a `console.warn` | A `trace.jsonl` silent-failure record, or report-only | Low. |
| #472 P0/P1 gate | `p01Open` counts a P0/P1 as open only when `running` **or** `pending` with deps satisfied (dispatchable) | Leave the policy, fix only the error classification | Low — one predicate. Note the module docstring already says "every **runnable** P0/P1 unit", so this makes code match its stated contract. |

## Assumptions & open questions

1. **`unavailable` closes its dependents but fans out to nothing else.** "No propagation at
   all" in the brief is read as *no lateral blast radius* (no fixture-name fan-out, no
   state fan-out, no run pause). Dependents are still closed by the kind-independent
   reachability pass, because the alternative is a deadlocked run. Flagging explicitly — this
   is the one place I read the brief rather than followed it literally.
2. **#472's ~2h13m is not fully recoverable by the gate fix.** At the traced moment two P0/P1
   units were genuinely `running`, and the run was on one serial lane (#477), so withholding
   P2 was correct priority policy. The fix recovers the *pending-but-not-dispatchable* case
   and stops the mis-logged stage `fail`; it does not rewrite the priority policy. Say so
   rather than claim the 2h13m back.
3. The pilot run `20260728T100433Z-e4466533` is not touched. No re-run.

## Steps

TDD throughout — failing test first, per `CLAUDE.md`.

**#469 + #471 + #472 (one design, landed in dependency order)**

1. `scenarioStatus.mjs` — add `unsupported` to `SCENARIO_RESULT_STATUSES`. Pass-bias guard
   unchanged (off-enum still → `blocked`).
2. `campaignScheduler.mjs` — add `unavailable` to the propagation table returning
   `{ pauseRun: false, events: [] }`; add `unreachableUnitEvents(view, statuses)` (pure,
   transitive, closes non-terminal units whose campaign dependency can no longer reach `pass`).
3. `campaignScheduler.mjs` — `propagationEventsForFailure` returns `orderSensitive` alongside
   `events`: the diff between the actual fan-out and the counterfactual computed without the
   `notTerminal` filter. Computed generically, so `fixture`, `reset` and `product_assertion`
   all report it.
4. `v3ExecutionRuntime.mjs` — add `unavailable` to `FAILURE_KINDS`; `applyFailurePropagation`
   applies kind events, then the closure pass, then records `order_sensitivity` entries on the
   journal document and warns.
5. `campaignScheduler.mjs` — `selectRunnableUnits`: `p01Open` requires `running` or
   dispatchable-`pending`.
6. New `v3IdleDispatch.mjs` — pure `classifyIdleDispatch(view, statuses)` →
   `{ kind: 'awaiting-inflight' | 'deadlock', units }`. `runV3Execution` returns a non-error
   wait for `awaiting-inflight` (no stage `fail` in `trace.jsonl`); `deadlock` throws naming
   the stuck units.

**#470** — `finalReportScenarios.mjs`: third branch in `synthesizeMissingResults` for a unit
whose manifest `initial_status` is `conditional` with zero journal events → `conditional`,
naming the master that never passed; drop the crash speculation. Seed `countScenarioStatuses`
buckets from the enum, not a literal.

**#474** — generalize `backfillDepClassifierUsageSidecar` to every orchestrator-level
(non-`PER_UNIT_AGENTS`) request with no recoverable usage, and let `readMarkdownUsage` fall
back to the `<label>.usage.json` sidecar when a markdown output carries no `## Usage` block.
Covers `final-report` (`qa-run-summarizer`).

**#477** — compare the Stage-5 object-creation account (`QA_LIBRARY_DEFAULT_USER`) against the
resolved Stage-6 lane accounts; when they differ and the objects manifest holds per-user-scoped
objects, record a loud `per_user_fixture_risk` in `lane_auth.json` and fall back to serial.

**#478** — remove the manufactured citation from the qa-plan-orchestrator drafting prompt (or
give `standard-qa-checklist.md` a real budget). Decide from the prompt source.

**Docs** — rewrite `reference/coverage-contract-v3-propagation.md` to document the shipped
taxonomy; update `TODOS.md`; refresh the handoff.

## Verification

| Outcome | Proof |
|---|---|
| Each behaviour change | Its own failing-then-passing test under `scripts/test/…` |
| No ratchet regressions | `npm run ratchet:qbt` and `npm run ratchet:qpo` |
| No new suite failures | `npm run test:vitest`, diffed against the baseline below — not against a single run, per the load-flake caveat |

### Baseline on `main` @ `cef7bc88` (captured 2026-07-29, this worktree)

Full run: **7 files / 12 tests failed, 14510 passed** (622s). Each failing file was then re-run
in isolation, which splits them cleanly:

| file | full run | isolation | verdict |
|---|---|---|---|
| `qa-plan-gap-miner/run.help` | 1 failed | 1 failed | **pre-existing** |
| `qa-plan-gap-miner/run.boundaryProposals` | 4 failed | 4 failed | **pre-existing** |
| `qa-plan-gap-miner/run.missingFindings` | 3 failed | 3 failed | **pre-existing** |
| `qa-plan-orchestrator/runPhase2_5` | 1 failed | 1 failed | **pre-existing** |
| `skillGovernance/featureKeyedBacklink` | 1 failed | 1 failed | **pre-existing** (ENOENT — `knowledge/domain/advanced-sort-editor-column-axis-metric-sort-library-report-BCIN-8337.md` does not exist) |
| `defects-analysis/orchestrate.integration` | 1 failed (274s) | 4 passed | load flake |
| `qa-plan-orchestrator/fixtureGeneration/generateFixture` | 1 failed (52s) | 7 passed | load flake |

So the true baseline is **5 files / 10 tests**, exactly the set named in the brief. The two
extras carry the `spawnSync`-timeout signature the previous handoff diagnosed (long duration,
empty stdout where an error message is expected). `qaSkillDocumentationDiagrams` and
`skillGovernance/vitestConfigParity`, failing in the previous session, both pass here.
| `unsupported` is reachable end-to-end | A test that writes a `result.json` with `status: "unsupported"`, ingests it, and asserts the journal records it and the run still completes |

## Out of scope

- Re-running the BCIN-8194 pilot, or editing run `20260728T100433Z-e4466533`.
- Changing the P0/P1-before-P2/P3 priority policy itself.
- The pre-existing `main` failures (`qa-plan-gap-miner` run.{help,boundaryProposals,missingFindings}, `runPhase2_5`, `skillGovernance/featureKeyedBacklink`) unless the baseline shows otherwise.
