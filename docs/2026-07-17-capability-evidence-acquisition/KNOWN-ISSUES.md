# Known issues after the capability-evidence-acquisition work (PR #361)

Session: 2026-07-17. This is the honest record of everything found-but-not-fixed. It is deliberately
comprehensive: filed GitHub issues, plus the items that were consciously **not** filed, with the reason.

## The headline: blocker #4 is NOT resolved

The plan set out to make capability-matrix evidence *acquirable*. All four blockers were repaired and the
lane is **correct where it runs** — but the live canary (`npm run canary:capability-fetch`) still returns
`exit 1, CANARY_NO_GROUNDED_ARTIFACT` on the author's machine.

The live BCIN-8194 Phase-2.5 run (Step 9) proved it is **not** the plan's predicted "found nothing" outcome:
research *succeeded*. Tavily found the exact right document
(`.../Workstation/en-us/Content/history_list_subscription.htm`). It is unfetchable only because corporate
split-horizon DNS maps `www2.strategy.com` → a private IP and the SSRF guard correctly refuses it — a
correct security control that cannot distinguish this from an attack. On a public-DNS network it would
*plausibly* (not provenly) succeed, modulo the redirect gap (#364).

**Consequence:** re-declaring `capability_applicability=not-applicable` for BCIN-8194 would be a **false
declaration** (the doc exists; the lane applies). Do not "clear" the halt that way.

## Filed GitHub issues (genuine, actionable defects)

| # | Title | Severity | Origin |
|---|-------|----------|--------|
| [#362](https://github.com/xuyin_mstr/qa-skills/issues/362) | `capabilityErrors` / `enforceSpineValidation` halt names an inert `--resume` remedy | bug | pre-existing; sibling of the halt fixed in this PR |
| [#363](https://github.com/xuyin_mstr/qa-skills/issues/363) | `CAPABILITY_FETCH_PROMPT_BUDGET_EXHAUSTED` remedy is unactionable ("repair the manifest/artifacts") | bug | pre-existing (`e6990986`); surfaced by the live Step-9 run |
| [#364](https://github.com/xuyin_mstr/qa-skills/issues/364) | HTTP fetch rejects allowlisted→allowlisted redirects (microstrategy.com→strategy.com rebrand) | bug | found in Task 3; "instrument only" was the operator call |
| [#365](https://github.com/xuyin_mstr/qa-skills/issues/365) | `refine.spineResolve.test.mjs` fails from the skill dir with a doubled path (CWD-relative) | bug | pre-existing; found verifying the isolation fix |
| [#366](https://github.com/xuyin_mstr/qa-skills/issues/366) | `canary:capability-fetch` silently skips because it doesn't load `.env` | bug | usability; cost real diagnosis time |

#362 and #363 are two more instances of this plan's **signature bug** — *a halt whose `NEXT_ACTION`
cannot be followed*. That pattern occurred four times inside this PR (the original wedge; the discovery
livelock; `--resume`; and the swallowed discovery halt on `--refine`), each caught only by reproducing it.
These two are the same class in adjacent, pre-existing paths.

## Deliberately NOT filed (with reasons)

- **`eval:capability-article` is RED (18 ungrounded values in `capability-matrix-advanced-sort.md`).**
  This is authorship debt in an existing flagship article, explicitly out of this plan's scope. It is
  **already tracked** by the RED baseline pin added in this PR (`benchmarks/capability-article/baseline.json`
  + `baselinePin.mjs`), which catches 18→19 and any PASS→FAIL regression. No new issue needed; the pin is
  the tracker. Padding the article to move the RED is forbidden.
- **`featureKeyedBacklink.test.mjs` fails deterministically.** Not a code bug — it reads
  `knowledge/domain/advanced-sort-...-BCIN-8337.md`, which a *prior* session renamed to
  `...archived-20260717` and left as **uncommitted worktree state**. It will pass once that pre-existing
  archival decision is resolved on the branch it belongs to. Nothing to file against the codebase.
- **`run.missingFindings.test.mjs` (and a "moving flaky slot" — `runBatch`, `commitConcurrency`) flake
  under parallel load.** Real but low-value and timing-dependent; passes in isolation. Recorded as an
  observation, not filed. If it becomes a CI nuisance, file then with a concrete reproduction.
- **Deferred code-cleanliness minors (not defects):**
  - repo-root one-liner duplicated between `capabilityFetchRunner.mjs:55-63` and `runPhase.mjs:449`
    (a shared `getRepoRoot()` export would dedupe — deliberately matched the existing idiom);
  - the `import.meta.url` `../../../..` hop has a theoretical blind spot under `FQPO_CANONICAL_SKILL_ROOT`
    / `candidate_snapshot` (`workflowState.mjs:57-70`) — inherited verbatim from `runPhase.mjs:449`, not
    introduced here;
  - `capabilityFetchRunner.test.mjs` grew to 641 lines (worth a future split, no correctness impact);
  - `spineCompletenessContract.mjs` `warnings` is now a permanently-empty array (kept for return-shape
    stability after the parity-diagnostic retirement).
  These are cleanups, not bugs; filing them as issues would be noise.

## Operational note (not a code bug) — the `git stash` incident

A subagent accidentally ran a bare `git stash` in this worktree — the exact forbidden command, in a repo
holding 25 of the operator's stashes. It self-disclosed and recovered its own work (committed as
`4a3bd1bc`). **Verified: nothing of the operator's was lost** — all 25 operator stashes are intact,
shifted to `stash@{1}`..`stash@{25}`; the stray `stash@{0}` contains only this branch's WIP and is already
committed. It was **left in place deliberately** — dropping a stash is destructive and is the operator's
call.

Lesson: forbidding the command in every prompt was **not sufficient** to prevent it. If this repo keeps a
large stash stack, a pre-tool/pre-commit hook blocking `git stash`/`reset`/`checkout`/`clean` in worktrees
is the real guardrail.

## Controller errors this session (for the record)

Two pieces of controller guidance were wrong and each cost a review round; both were caught by review:
- Told Task 2 that using the HTTP client would break the argv receipt model — false (`runHttpAdapters`
  already synthesizes a non-literal argv).
- Told Task 6 to merge `requiredConsumption` into the `hardErrors` bucket — unnecessary (it never entered
  the degrade computation) and worse than the standalone check the implementer chose (which carries the
  exit code and remedy clause).
