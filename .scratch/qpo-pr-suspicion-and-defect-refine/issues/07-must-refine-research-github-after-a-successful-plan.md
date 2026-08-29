# Must Refine re-search GitHub after a successful plan?

Type: grilling
Status: resolved
Blocked by: 01

## Question

[How does live vs frozen GitHub treat defect-linked and late PRs?](01-how-live-vs-frozen-github-treats-fix-prs.md) is the fact base. A late merged fix PR after GitHub status is already `available` is the BCIN-9016 / PR #1676 shape.

Must [[Refine]] re-search GitHub on every invocation, only when Jira tree membership changed, only when the operator passes a new PR, or stay as today (retry nonterminal / marker-newer only)?

Resolve: the trigger, what is re-fetched (keys, diffs, both), fail-closed vs warn, and how frozen-bound runs stay frozen. Do not mix live Refine with frozen-evidence replay.

## Answer

On a **live** `simplified` `--refine`, re-gather **Jira then GitHub every invocation**, including when GitHub status is already `available` or `legitimately_empty`. Do not stay on today's nonterminal-only retry (`freshUpdateMarkers` unwired). Do not gate GitHub on Jira having changed. Do not require an operator-passed PR.

“New issues come in” is why Jira is in the payload and runs first. “New PRs committed” can happen on keys already in the tree, so GitHub still runs when Jira bytes are unchanged. If Jira and GitHub both come back identical, `REFINE_NOOP`.

**Payload (live).** Same Phase 1 gathering for those two families, in order:

1. Refresh the Phase 1 key inventory from live Jira tree JQL (Feature/Story/Task **or** in-tree Defect/Bug). Keep the run’s `--as-of` / `--exclude-defects` stamp — do not drop the cutoff.
2. Jira evidence agent (`jira_issue_`, `jira_related_issues_`).
3. GitHub evidence agent (`github_diff_`, `github_traceability_`, `github_raw_diff_`) against that refreshed in-tree key set.

Confluence and Figma stay on today’s Refine paths. [[Generator-visible]] membership stays [Which defect-linked PRs become generator-visible evidence?](06-which-defect-linked-prs-become-generator-visible.md). Out-of-tree defect-only PRs stay [How does an unlinked escaped defect become Refine input?](11-how-does-an-unlinked-escaped-defect-become-refine-input.md).

**Fail-closed (live).** Auth/network/agent failure on Jira or GitHub **halts** Refine: no dispositions, no new `qa_plan_final.md`, previous artifacts remain in `context/` (no archive-then-hole). Never classify a failed look as `legitimately_empty` or as empty Jira. Do not start GitHub with a half-refreshed key set. Incomplete raw-diff parts stay non-blocking (same as Phase 1).

**Frozen-bound.** `--refine` re-runs **neither** Jira nor GitHub. Replay the lock. Mixing live Jira or GitHub into a frozen-bound refine is refuse / fail-closed. Do not mix live Refine with frozen-evidence replay.

**Not this ticket.** What the planner must surface from a newly visible PR is [What counts as a suspicion the planner must surface?](08-what-counts-as-a-suspicion-the-planner-must-surface.md). Whether Refine rewrites suspicion findings or the Automation section from that evidence waits on appearance tickets.

## Comments

- 2026-08-28: claimed for frontier grilling (wayfinder session continuing `docs/handoffs/2026-08-28-qpo-pr-suspicion-and-defect-refine.md`). Round 1 in progress.
- 2026-08-28: Round 1 agreed Q1 option 1 (every live `--refine` re-searches GitHub, including when status is already `available` / `legitimately_empty`; same in-tree key policy as [Which defect-linked PRs become generator-visible evidence?](06-which-defect-linked-prs-become-generator-visible.md); out-of-tree still [How does an unlinked escaped defect become Refine input?](11-how-does-an-unlinked-escaped-defect-become-refine-input.md)). Q2 option 1 (frozen-bound `--refine` never re-runs GitHub; mixing live GitHub into a frozen-bound refine is refuse / fail-closed). Round 2 probes what is re-fetched and fail-closed vs warn.
- 2026-08-28: Round 2 agreed Q4 option 1 (GitHub re-search failure is fail-closed: halt, no plan write, keep previous GitHub artifacts, never classify a failed look as empty; raw-diff incompleteness stays non-blocking; identical bytes still `REFINE_NOOP`). Q3: operator prone to option 3 (re-dispatch Jira agent then GitHub) because Refine should pick up new issues and new PRs; also said “only when the jira tickets updated, new prs can be fetched.” That phrase may be why Jira is in the payload, or it may retract Q1 for same-key late PRs. Round 3 probes that.
- 2026-08-28: Round 3 agreed Q5 option 1 (every live `--refine` re-dispatches Jira then GitHub; GitHub still runs when Jira is unchanged; “only when Jira updated” was payload ordering, not a GitHub gate). Q6 option 1 (Jira failure fail-closed, same as Q4; do not start GitHub on a half-refreshed key set). Q7 option 1 (frozen-bound `--refine` re-runs neither Jira nor GitHub). Resolved.
