# Feasibility — excluding linked defects from jira/github evidence on a backtest or replay

**Status: feasibility note, not a brief. Nothing is scheduled.** Written 2026-07-31 in answer to
"for backtest / replay when jira and github fetch PRs, they should exclude the linked internal
defects — check if it's feasible".

## The problem, stated

A backtest replays a feature the pipeline has already seen, to calibrate what the planner would
have produced at the time. Defects linked to that feature were filed **after** it shipped — they
are precisely the things the plan should have caught. Feeding them into phase 1 hands the planner
the answer key, and the resulting plan "predicts" defects it was told about. That is look-ahead
leakage, and it inflates every backtest score derived from it.

## Verdict: feasible, and cheaply — the discriminator already exists

`phase1JiraRequirements.mjs` already mandates a `## Linked Key Inventory` table whose `relation`
column is a **closed vocabulary of exactly five values**:

```
parent | child | subtask | linked_customer_defect | linked_internal_defect
```

So "which of these keys is a linked internal defect" is already a structured, first-class fact the
jira leg is required to record. Nothing has to be inferred, parsed out of prose, or re-fetched.

## Where the exclusion would go — three points, increasing invasiveness

**1. The GitHub search set — smallest, and exactly what was asked for.**
`evidence/linkedKeySet.mjs` builds the GitHub leg's search set by reading the **`key` column only**;
it ignores `relation` entirely. So today an internal-defect key flows straight into the PR search.
Adding a relation-aware filter to `collectLinkedKeys` is a pure-function change with an obvious
test, and it does exactly what the request says: the jira artifact still *records* the defects (they
stay in the inventory table, auditable), but no PR is searched for them.

**2. The jira artifact's own content — more invasive.**
`phase1JiraRequirements.mjs:20` explicitly orders the opposite today: *"Include ALL linked internal
defects (typically DE-*, linked similarly): root cause, regression risk."* Suppressing that needs a
conditional prompt variant, and the artifact is read by every later phase, so the blast radius is
wider than point 1. **Point 1 without point 2 is a half-measure**: the defect's root-cause prose
would still be sitting in `jira_related_issues_<KEY>.md` for the drafting agents to read, which is
the more direct leak of the two. If the goal is a clean backtest, both are needed.

**3. The knowledge lane — the leak that survives points 1 and 2.**
`qa-plan-gap-miner`'s default mode mines cross-functional pattern articles **from a feature's QA
plan and its defect report**, writing them to `knowledge/cross_functional/`. Phase 0's wiki
retrieval and phase 4.5's XF reservoir then retrieve those articles. So a backtest that scrubs
defects out of phase 1 can still be handed the same defects' lessons, laundered through the wiki,
at phase 0 and phase 4.5. Any honest defect-exclusion mode has to decide what to do about this —
most likely excluding XF articles whose provenance names the feature under test.

## Four caveats, each verified against the real artifacts

**1. BCIN-8194 cannot demonstrate this.** Its own
`jira_related_issues_BCIN-8194.md` inventory reads:

```
| linked customer defect | _none_ | — | — | — | — |
| linked internal defect | _none_ | — | — | — | — |
```

with the note *"BCIN-8194 has zero native issue links."* The exclusion would be a **no-op** on this
feature. Implementing it against BCIN-8194 would produce a change that passes every test and
demonstrates nothing; a feature with real linked defects is needed to prove it works.

**2. The real artifact does not use the mandated vocabulary, and a strict filter would silently
match nothing.** That same file writes `child (parent field)`, `subtask of BCIN-9107`,
`linked customer defect` and `linked internal defect` — spaces, not underscores, with parenthetical
qualifiers — against a contract that says the value MUST be exactly `linked_internal_defect`. That
artifact was fetched 2026-07-17, before Stage 3 landed the requirement, so it is not evidence of a
live bug; but **there is no validator on the `relation` column**, so nothing would catch the drift
if it recurred. A filter here must either normalize (lowercase, collapse spaces/underscores, strip
parentheticals) or ship alongside a validator that enforces the vocabulary. Matching the five
literals exactly, with no normalization, is the one implementation that would fail silently — which
is the worst outcome for a leakage control, because a leaky backtest still looks clean.

**3. Excluding only INTERNAL defects is a partial cutoff.** `linked_customer_defect` carries the
same look-ahead property: a customer defect against a shipped feature is also information from
after the fact. If the goal is "no post-release knowledge", both relations belong in the filter and
the flag should say so.

**4. It interacts with check 3.7.** A smaller key set means a smaller change set, so a backtest run
compared against `github_change_set_BCIN-8194.golden.json` (21 ids) would report a recall
regression that is actually the exclusion working as designed. The golden fixture would need a
backtest variant, or the comparison needs to know the mode it is comparing.

## The alternative worth weighing: a date cutoff instead of a type filter

A relation filter asks "is this a defect". The more principled backtest question is **"did this
exist yet"** — exclude any linked issue whose `fields.created` is after the feature's ship date
(its `fixVersion` release date, or the merge date of its last implementing PR). That is
taxonomy-independent, catches post-release *stories* and scope additions as well as defects, and is
the standard way to avoid look-ahead in a replay.

It costs more: a cutoff date has to be resolved per feature, and `fields.created` has to be fetched
per linked key. It also does not solve caveat 3 above by itself — the wiki lane still needs
handling either way.

**Recommendation if this gets picked up:** do point 1 + point 2 behind one flag, normalize the
relation value rather than matching literals, pick a feature with real linked defects to prove it,
and decide caveat 3 (the knowledge lane) explicitly rather than discovering it later. Treat the
date cutoff as the follow-on if the type filter proves too blunt.
