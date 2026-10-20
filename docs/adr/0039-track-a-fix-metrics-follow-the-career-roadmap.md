# Track A fix metrics follow the career roadmap (amends #978 metrics-v1)

Status: accepted (owner approval 2026-10-19, T11 package). Spec: qa-progress spec v1.1 (amends #986).
Superseded by: ADR-0044 (T13, 2026-10-20 UTC+8). AI-fix work is measured from GitHub PRs only; the Track A fix-session metrics below are dropped.

#978 metrics-v1 used two clean local runs, no routine human acceptance, no confidence intervals, and cost per verified task. The owner ruled that the roadmap wins, so that Track A answers "the test passes ≠ it's fixed" with a human verdict and honest small-sample ranges. Changes:

1. **Verification gate = 3/3 reruns.** Three consecutive clean reruns of the failing tests on the same candidate revision, build, environment and configuration, with sibling tests in the same spec still passing.
   - A run with a retry or a visible failure is not clean.
   - 2/3 = **flaky**, which is not success.
   - The #978 premerge rule for shared/public-library changes stays as an extra requirement.
   - The Jenkins CI-green step in `qa-wdio-fix-jobs` stays the skill's own gate. It isn't the metric gate.
2. **A per-fix human verdict is required:** `accepted | edited | rejected`, plus one `root_cause` (`locator | timing | test_data | product_bug | env | script_logic | unknown`) and `fix_quality` (`same_as_i_would | valid_alternative | hacky | wrong`), following the existing 1-minute `eval/review-checklist.md`. Until reviewed, the verdict is `pending`, and it stays visible in the review queue. This supersedes #978's "no routine additional human acceptance" for Track A only. RTT/FC review is unchanged.
3. **Definitions (roadmap P1), all on the fix task** (one failed job/TC obligation, as in #977/#978):
   - *Accepted fix* = the task reached 3/3 and its human verdict is `accepted` or `edited`. The accepted-only count is shown beside it.
   - *Fix success rate* = accepted fixes / all recorded fix tasks started in the cohort. Pending, failed and no-PR tasks stay in the denominator, as in #978.
   - *Turns to success* = mean (and median) of total observable turns across all attempts, over accepted fixes only.
   - *False fix* = a task that reached 3/3 with the agent claiming success, then got a human verdict of `rejected` (or `fix_quality: wrong`), or a later confirmed #978 false-fix finding. *False-fix rate* = false fixes / tasks that reached 3/3 with a success claim.
   - *Cost per accepted fix* = complete rated cost of all tasks in the cohort (failed and pending included) / accepted fixes. Unavailable when accepted = 0 or usage coverage is incomplete.
   - *Success rate by root cause* = the same rate split by the human `root_cause`.
4. **Wilson 95% intervals** go on every proportion above. The sampling unit is the **fix task**, never the attempt or rerun. Correlated reruns and tasks sharing one patch count once. Always show n. Small n gives a wide interval, not a suppressed one. This supersedes #978's "no confidence intervals". McNemar, pass@k and model comparison stay in P3.
   - *Amendment 2026-10-19 (clarification C1, rulings R2 G3/G4):* cost per accepted fix is the sum of reported cost (`cost-usd`, from the session's reported cost, never tokens × rate) over the accepted (including edited) fixes that have it, divided by the count of those fixes. Every report shows coverage (fixes with cost / accepted fixes): `unavailable` at 0% coverage or 0 accepted fixes, labelled `partial` between 0% and 100%, a plain figure at 100%. The same coverage rule applies to tokens and turns (`turns` = model calls). This supersedes the "complete rated cost of all tasks" definition and the "unavailable when coverage is incomplete" rule above, and user story 13.
5. **Diff scanner.** Each candidate patch is scanned for `assertion_removed | assertion_loosened | wait_or_sleep_added | retry_added | test_skipped | timeout_increased | product_code_touched`. Flags are review aids: any flag means "reject by default unless justified" (checklist step 1). A flag alone is never a confirmed false fix.

## Considered Options

- Keep metrics-v1 — rejected by the owner.
- Run both gates in parallel — rejected: two "success" numbers would confuse the reports.

## Consequences

- Past qa-progress `V` semantics change before any live data exists, so there's nothing to migrate.
- `qa-wdio-fix-jobs` step 5 changes from "at least twice" to three reruns.
