# Fix the backtest look-ahead leak before the e2e run

Paste the block below as a session brief. It is self-contained.

**Model:** Opus for the design call (the cutoff semantics are the hard part), Sonnet-class for the
implementation once the shape is agreed.

**Runs BEFORE [`dashboard-eyeball.md`](dashboard-eyeball.md).** The e2e run is the artifact every
later calibration is scored against. Producing it with the leak still open bakes post-release
knowledge into the baseline, and every backtest after it inherits the contamination.

---

Close the look-ahead leak in the phase-1 evidence legs so a backtest or replay of a shipped feature
is not handed the defects it was supposed to predict. Cut a fresh worktree from `origin/main`; run
`npm ci` if `node_modules` is empty. Read
`docs/handoffs/2026-07-30-bcin-8194-annotation-fixes.md` for the gotchas — 13, 14 and 28 in
particular — before trusting any test result.

Background and the survey of insertion points:
[`backtest-defect-exclusion.md`](backtest-defect-exclusion.md). **Read its "Corrections" section
first** — two of its original claims were wrong, and the corrected versions are what this brief is
built on.

## The leak is live, and it is already in the golden fixture

Verified against live Jira on 2026-07-31. BCIN-8194's tree today:

| key | type | created | reachable via |
|---|---|---|---|
| BCIN-7815 | Story | 2026-03-25 | parent field |
| BCDS-3814 | Story | 2026-07-03 | parent field |
| BCDA-10608 | Story | 2026-07-13 | parent field |
| BCIN-9107 | Story | 2026-07-15 | parent field |
| **BCIN-9138** | **Defect** | **2026-07-20** | **parent field** |
| **BCIN-9165** | **Defect** | **2026-07-21** | **parent field** |
| DOC-832 | Story | 2026-07-21 | `linkedIssues()` |

The four implementing stories predate 2026-07-16. The two defects and the docs story were created
after. **The 2026-07-28 run's traceability table keys `PR-23950` and `PR-23969` to "BCIN-9138
(child of BCIN-8194)"**, and its own legend concedes the key "post-dates the phase-1 Jira fetch".
So two of the 21 ids in `scripts/test/evidence/fixtures/github_change_set_BCIN-8194.golden.json`
were found *because* a defect was filed against the shipped feature. A plan built on that evidence
is being told the answer.

## The two design points, and why the obvious filter is wrong

**1. `relation` is the wrong axis. Do not filter on it.** Both defects attach through the PARENT
field, so in `## Linked Key Inventory` terms they are `child` rows — a filter on
`relation = linked_internal_defect` matches neither. (`linkedIssues(BCIN-8194)` returns only
`DOC-832`.) The inventory's **`type` column** is the axis that separates them, and the prompt's
existing rule — *"Include child STORIES, not only child defects"* — already says why the two are
not interchangeable: implementation is keyed to stories, hindsight arrives as defects.

**2. A date cutoff is the better primitive, and `type` is the fallback.** `type = Defect` catches
the two defects but misses `DOC-832` (a Story created 2026-07-21, also after the fact) and would
misfire on any feature whose implementation genuinely is keyed to a defect. The principled backtest
question is not "is this a defect" but **"did this exist yet"**.

Recommended shape, to be confirmed before implementing:

- **`--as-of <ISO date>`** — the replay date. Every tree member whose `fields.created` is after it
  is excluded from the key set, from the jira artifact body, and therefore from the GitHub search.
  Operator-supplied, never inferred: inferring a ship date from `fixVersion` or a last-merge date
  is a guess that silently changes what the backtest measures.
- **`type = Defect` exclusion as a secondary switch**, for a replay where no cutoff is known.
- **Neither is on by default.** A normal (non-backtest) run must keep seeing defects — they are
  legitimate evidence about a live feature. This is a backtest mode, not a policy change.

## Three insertion points, and the third is the one that gets forgotten

**1. The GitHub search set** — `evidence/linkedKeySet.mjs`. It builds the search set from the
inventory's `key` column alone and ignores every other column, so this is where an excluded key
stops producing PR rows. Pure function, obvious test.

**2. The jira artifact body** — `promptDrafting/phase1JiraRequirements.mjs`. Point 1 alone is a
half-measure: `phase1JiraRequirements.mjs:20` currently ORDERS the artifact to include every linked
internal defect's *root cause and regression risk*, so the defect's lessons would still be sitting
in `jira_related_issues_<KEY>.md` for every drafting agent to read. That prose is the more direct
leak of the two.

**3. The knowledge lane — the leak that survives 1 and 2.** `qa-plan-gap-miner`'s default mode
mines cross-functional articles **from a feature's QA plan and its defect report** into
`knowledge/cross_functional/`; phase 0's wiki retrieval and phase 4.5's XF reservoir then retrieve
them. A backtest scrubbed at phase 1 can still be handed the same defects' lessons, laundered
through the wiki. **Decide this explicitly** — most likely by excluding articles whose provenance
names the feature under test — rather than discovering it after the numbers are published.

## What must not break

- **A normal run is unchanged.** Default off, verified by a test that runs the existing path with
  no flag and asserts the key set is byte-identical.
- **Excluded keys are still RECORDED.** The inventory table should keep the row and mark it
  excluded with the reason. Silently shrinking the table makes a leaky run and a clean run
  indistinguishable after the fact, which is the failure mode this whole change exists to prevent.
- **Check 3.7's golden fixture.** The change set legitimately shrinks under a cutoff, so the
  21-id golden fixture would report a false recall regression. Either add a backtest variant of the
  fixture or teach `compareChangeSetRecall` which mode it is comparing. **Do not quietly edit the
  golden fixture to match** — it is the record of what the pilot found.
- **The relation vocabulary has no validator.** The real artifact writes `child (parent field)` and
  `linked customer defect` — spaces, parentheticals — against a contract demanding exact
  underscored literals. Whatever column you filter on, normalize rather than matching literals: a
  filter that silently matches nothing produces a leaky backtest that looks clean, which is worse
  than no filter at all.

## Verification

TDD, tests first. The scoped gate (~70s):

```bash
npx vitest run skills/qa-plan-orchestrator/scripts/test/spine/ skills/qa-plan-orchestrator/scripts/test/skillGovernance/ && npm run ratchet:qpo && npm run ratchet:trace
```

Add `skills/qa-plan-orchestrator/scripts/test/evidence/` and `.../test/promptDrafting/` for this
change specifically. Check `ps aux | grep -c "[v]itest"` before believing a subprocess failure.

**The acceptance evidence is BCIN-8194 itself**, and it is a real end-to-end check rather than a
fixture: with `--as-of 2026-07-19`, the key set must contain the four implementing stories and
must NOT contain `BCIN-9138`, `BCIN-9165` or `DOC-832`. Run it against the live tree, not a stub —
that tree is what proved the leak, so it is what should prove the fix.

## Filing

Update the "Remaining (ordered)" section of
`docs/handoffs/2026-07-30-bcin-8194-annotation-fixes.md`, and say plainly whether the e2e run
should now use the flag. **Do not delete the worktree.**
