# AI-fix work is measured from GitHub PRs only; fix-session metrics are dropped

Status: Proposed (T13, 2026-10-20 UTC+8). Spec: T13 spec (qa-progress measures confirmed PRs, AI closes and RCAs).
Supersedes: ADR-0039 (Track A fix metrics), ADR-0040 (event lineage for fix records).

On 10-19 the fix-jobs run touched 57 files but left 0 records, because every Track A metric depended on the agent remembering to run `record` by hand (survey F). The owner ruled (D1) that qa-progress stops capturing and reporting fix-session data altogether: turns, tokens, cost, the 3/3 rerun gate as a metric, safety-scan flags, per-fix verdicts and false-fix rate. AI-fix and new-automation work is measured from the PRs that `xuyin_mstr` opens in `mstr-kiai/web-dossier` with the `Test Automation` label. A PR exists whether or not anything was recorded.

**Considered options:** keep Track A and fix the recording (rejected: it still depends on the agent, and the owner doesn't want to give per-fix verdicts); capture usage silently but not report it (rejected, D16: P3 gets its own side project).
**Consequences:** the recorder, `review-fix`, the Track A metrics, the fix-attempts view and the `eval/` projection become dead code and are removed (T13-08). ADR-0041 (no targets before a baseline), ADR-0042 (career content lives in the bot) and ADR-0043 (Track B shard) still stand.

**Amendment 2026-11-22:** by owner decision (SPEC-verify-areview-cost D3), the harness-scorecard measures fix sessions' cost and outcome, in its own Automation fix tab. This ADR's lesson still holds: PRs are still matched from GitHub when nothing was recorded. A qa-wdio-fix-jobs fix with no `pr-link` event claims the earliest unclaimed web-dossier PR opened after the run that changes its spec files or names its TC (`collector/settle/fixPrs.mjs`, shown as "matched by GitHub"), and never matches by spec file a PR whose changed files are unread.
