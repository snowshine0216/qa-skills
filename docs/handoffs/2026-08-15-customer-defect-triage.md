# Handoff — Customer Defect Triage

## Goal

Implement the approved [Customer Defect Triage Page Design](../superpowers/specs/2026-08-09-customer-defect-triage-page-design.md) through the test-first [implementation plan](../superpowers/plans/2026-08-09-customer-defect-triage-implementation.md).

## Acceleration directive — start here in every session

**`--proposal-needed` T15 is complete. Stop for `xuyin` to review http://127.0.0.1:4319/.** Do not Assign, do not send Teams/Feishu, do not treat any proposal as accepted, do not start rollback / Jenkins / Stage 7 write-gate until that review.

## Locked user rules (2026-08-15) — do not re-litigate

| Rule | Meaning |
|---|---|
| Escalated ⇒ no human or AI assign | Includes scheduled `BCFR-5847` |
| Rostered QE comments ⇒ not proposal-eligible | `BCDA-10857` / `BCVE-9108` stay Assign-off |
| Affected Customers / Latest status | Live Jira overlay only. No prefixes. v2 stays body-free |
| Default live table | `processing=all`, newest Jira `updated` first |
| No Teams / no auto-assign | Still in force. T15 `notified: false` |
| First live ranking | Observe-only. Scores shown; none accepted (no cohort lower bound) |

## Stage status

- Dashboard-fix plan: implemented (six-card strip + attention queue + stale tab).
- In progress: **Stage 7**. Shadow + canary approved. Prod hours T13 (no rank) and **T15 (`--proposal-needed`)** driven. Ranking is observe-only.
- Integration: `codex/customer-defect-triage` at `ebfc1585` (worktree on `codex/customer-defect-triage-s7-surface`).
- Sealed skeleton: `11d7a013`. Do not amend. Do not rewrite sealed shadow/canary or `promoted.json`.

## Branch + PR

- Live work: `codex/customer-defect-triage-s7-surface`. Metric-strip commit `84c07ec1`. Handoff tip was `ebfc1585`.
- Below-gate proposal copy (`No proposal · {qe} · {pct}% < 90% gate`) is **uncommitted** in the worktree (`scripts/lib/view/comment.mjs` + triage test). Needed so T15 scores are reviewable.
- No surface PR. Fast-forward only; never squash.

## Environment & ports

- Hour page: http://127.0.0.1:4319/ — **T15** projection `runtime/hours/run-2026-08-15T15/projection.json`. Serve PID last started as `60020`. Restart after `scripts/lib/**/*.mjs` or `static/**` edits.
- Production root: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage`.
- T15 run: `runs/run-2026-08-15T15/` (`spawn-manifest.json`, `result.json`, `report.json`, `ranking/scored.json`, `ranking/decisions.json`).
- Run lease file is **released**.

## T15 `--proposal-needed` (2026-08-15)

1. `run-once --proposal-needed` → `awaiting_outer_orchestrator` with 17 fingerprints.
2. Parent ranked all 17 roster-eligible tickets (12 QEs each). `rankEligibleCandidates` valid. `decideProposal` kept all as `human_review_required` / `below_threshold` because live lowerBound is null (new cohort; do not inherit Stage 4 0.85).
3. Resume with `disposition: human_review_required`. Completeness **incomplete**. **`notified: false`**. No Assign, no Teams.
4. Projection rebuilt from T14 overlay + T15 ingest + ranking. 49 rows.

Eligible ranked (live table shows these in the AI proposal column):

| Issue | Suggested QE | rawScore |
|---|---|---|
| BCVE-9871 | yihu | 0.82 |
| BCVE-9645 | yihu | 0.80 |
| BCVE-9836 | pchen | 0.79 |
| BCIN-8640 | xuyin | 0.78 |
| BCVE-9883 | pchen | 0.76 |
| BCDA-10775 | xuyin | 0.74 |
| BCFR-5960 | sxiong | 0.73 |
| BCED-6593 | sxiong | 0.73 |
| BCDA-9931 | xuyin | 0.72 |
| BCDA-11122 | xuezhang | 0.71 |
| BCDA-10742 | xuezhang | 0.70 |
| BCFR-5851 | xuyin | 0.69 |
| BCDA-10743 | sxiong | 0.68 |
| BCVE-9908 | yihu | 0.67 |
| BCVE-9510 | pchen | 0.66 |
| BCED-6647 | xuyin | 0.62 |
| BCVE-9909 | xuyin | 0.61 |

`BCFR-5960` Select QE still on (needs attention). `BCVE-9909` Assign still off (human already looked). Escalated still unranked / Assign-off.

## T15 live metric strip

| Card | Count | Note |
|---|---|---|
| All tickets | 25 | Live open-scope |
| Escalated | 4 | Unchanged |
| Needs AI or human schedule | 5 | Unchanged |
| AI proposed | 0 | Stage 3 card counts only `inTriage` + `disposition=accepted`. The 17 ranked keys are unscheduled but **not support-only**, so `inTriage=false` |
| Needs Human review | 0 | Same membership filter |
| No progress ≥14 days | 28 | Stale tab |

Review the **AI proposal column**, not the two Unscheduled cards.

## Done (with evidence)

- [x] Dashboard strip + attention queue + stale tab.
- [x] T15 `--proposal-needed` stop/resume. Report `completeness: incomplete`, `notified: false`.
- [x] 17/17 rankings validated and served. Sample: `BCFR-5960` → `No proposal · sxiong · 73% < 90% gate`.

## Remaining (ordered)

- [ ] `xuyin` reviews T15 proposals on http://127.0.0.1:4319/.
- [ ] Confirm whether unscheduled-not-support-only tickets should count on the AI proposed / Needs Human review cards.
- [ ] Confirm whether any below-gate suggestion should be accepted, discarded, or re-ranked.
- [ ] Commit the below-gate proposal-copy change if the copy is accepted.
- [ ] Rollback / Jenkins / `verify-real-rollout` / Stage 7 write-gate — only if asked.
- [ ] Feishu secret rotation. P5/P2 Stage 5 plan-hash amendment.

## Deviations

- Operations resume still stamps one ledger disposition for every fingerprint. Per-ticket ranking lives on `result.json` + the hour projection, not as 17 distinct ledger decision shapes.
- First live ranking is a new cohort. Stage 4 transform / 0.85 lower bound were **not** inherited, so nothing is `accepted`.
- AI proposed / Needs Human review cards stay 0 because Stage 3 summaries require `inTriage`.

## Awaiting human confirmation

- Are the 17 suggested QEs plausible?
- Keep observe-only, or change membership/card rules so ranked unscheduled tickets appear on the two Unscheduled cards?

## Gotchas & landmines

- Do not mark these 17 as `accepted` without a calibrated lower bound.
- Do not Assign from this session.
- Do not overwrite `promoted.json` (`11d7a013`).
- v2 source records stay body-free. Ranking input omitted customer names.
- Completeness-green can notify. T15 stayed incomplete on purpose.

## Next command to run

```bash
cd /Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills
# Page: http://127.0.0.1:4319/  (hour T15 ranked projection)
# STOP for xuyin ranking review. Do not assign. Do not send Teams.
```
