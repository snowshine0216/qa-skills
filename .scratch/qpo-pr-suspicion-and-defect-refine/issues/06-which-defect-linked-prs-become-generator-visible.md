# Which defect-linked PRs become generator-visible evidence?

Type: grilling
Status: resolved
Blocked by: 01

## Question

[How does live vs frozen GitHub treat defect-linked and late PRs?](01-how-live-vs-frozen-github-treats-fix-prs.md) is the fact base. Today frozen capture does not search Defect/Bug keys and drops defect-only and mixed-key PRs from generator-visible evidence. Live Phase 1 searches those keys. `--as-of` / `--exclude-defects` exist so a backtest does not get the answer key.

The destination requires paying attention to fix PRs and feature PRs. Which of these become generator-visible on a **normal** (non-backtest) run, and which stay excluded on frozen/backtest:

1. PR linked only to a Defect/Bug that is in the feature's Jira tree (parent/child/linkedIssues).
2. PR linked only to a Defect/Bug that is **not** in the tree (BCIN-9488 / #1676 if unlinked from the feature).
3. Mixed feature+defect PRs.
4. Open PRs.

Do not weaken the backtest answer-key firewall. Do not treat “search” and “generator-visible” as the same switch unless you mean that.

## Answer

On a **normal** (non-backtest) `simplified` run, keep live Phase 1 GitHub **search and record** as they are today. [[Generator-visible]] is those recorded rows. Do not add a live strip/halt for open PRs, in-tree defect-only PRs, or mixed PRs. Frozen/backtest keeps today’s firewall; live policy does not leak into frozen projection.

**Live inclusion (normal run).** A recorded PR is generator-visible iff it matches **at least one searched in-tree key** (Feature, Story, Task, **or** in-tree Defect/Bug — OR, not AND). The tree is today’s inventory JQL (`key = F OR parent = F OR issue in linkedIssues(F)`). Extra keys on that PR, including a Defect/Bug **outside** the tree, neither include nor exclude it. Do **not** add an out-of-tree key to the search set (no second hop).

| Shape | Normal run | Frozen / backtest |
|---|---|---|
| In-tree defect-only (merged or open) | Generator-visible. Search those keys; project if Phase 1 records the PR. | Stay excluded (`excluded_defect_key`). Do not search Defect/Bug keys. |
| Out-of-tree defect-only | Not searched; not generator-visible on the first plan. | Not searched. |
| Mixed (Feature/Story/Task **and** Defect/Bug among matches) | Generator-visible (satisfies OR). | Stay excluded (`excluded_mixed_defect_key`, whole PR). |
| Open, matched in-tree | Generator-visible. Feature-under-development in-scope; keep live Phase 1 rows. | Stay `open_non_citable` (not generator-visible). |
| Closed-unmerged | Not generator-visible (noise). Live already writes no row. | Stay `excluded_closed_unmerged`. |

Round 1 tentatively put open PRs off live artifacts; Round 2 **reversed** that: use all recorded PRs; only closed-unmerged are excluded as noise.

**Search vs generator-visible.** On live they are not a new pair of switches: search is the in-tree key set (already includes Defect/Bug); generator-visible is whatever Phase 1 records (merged and open). Frozen keeps both switches closed: Feature/Story/Task search only; generator-visible = merged non-defect `included` only. `--as-of` / `--exclude-defects` stay. This ticket does not change merged-only **citability** for collapse / shipped equivalence (live Phase 1 already: open is reportable, not proof of shipped product).

**Not this ticket.** Late re-search after GitHub is `available` is [Must Refine re-search GitHub after a successful plan?](07-must-refine-research-github-after-a-successful-plan.md). Unlinked discovery without an in-tree match is [How does an unlinked escaped defect become Refine input?](11-how-does-an-unlinked-escaped-defect-become-refine-input.md). What the planner must surface from a visible PR is [What counts as a suspicion the planner must surface?](08-what-counts-as-a-suspicion-the-planner-must-surface.md).

## Comments

- 2026-08-28: claimed for frontier grilling (wayfinder session continuing `docs/handoffs/2026-08-28-qpo-pr-suspicion-and-defect-refine.md`). Round 1 in progress.
- 2026-08-28: Round 1 agreed Q1 option 1 (in-tree defect-only merged PRs are generator-visible on a normal run; search those keys and project). Q2: do not search keys outside the tree; out-of-tree defects may still be accepted when they ride on a PR already found (Q3 path) — association rule still open. Q3: accept mixed on a normal run; operator reads inclusion as Feature/Story/Task **or** Defect/Bug, not AND. Q4 option 2 (open PRs off generator-visible artifacts, frozen `open_non_citable`). Q5 option 1 (frozen/backtest firewall unchanged). Round 2 probes the live inclusion predicate and open-row enforcement.
- 2026-08-28: Round 2 agreed Q6 option 1 (live inclusion = ≥1 in-tree searched key; extra out-of-tree keys neither include nor exclude; no second hop). Q7: do not alter live Phase 1 search/record. That contradicts Round 1 Q4 option 2; operator override: use all recorded PRs (open in scope while the feature is under development); only closed-unmerged are noise. Resolved.
