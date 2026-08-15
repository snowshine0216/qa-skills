# Handoff — Customer Defect Triage

## Goal

Implement the approved [Customer Defect Triage Page Design](../superpowers/specs/2026-08-09-customer-defect-triage-page-design.md) through the test-first [implementation plan](../superpowers/plans/2026-08-09-customer-defect-triage-implementation.md). **Do not start AI ranking until the dashboard / candidate-set plan is done.**

## Acceleration directive — start here in every session

**Next job: implement [dashboard and candidate-set fixes](../superpowers/plans/2026-08-15-customer-defect-triage-dashboard-fixes.md).** User reviewed `run-2026-08-15T13` and blocked `--proposal-needed`, Assign, rollback, Jenkins, and Stage 7 close-out until those fixes are on `:4319`.

## Locked user rules (2026-08-15) — do not re-litigate

| Rule | Meaning |
|---|---|
| Escalated ⇒ no human or AI assign | Includes scheduled `BCFR-5847` |
| Rostered QE comments ⇒ not proposal-eligible | `BCDA-10857` / `BCVE-9108` stay Assign-off |
| Affected Customers | Live Jira text (including ADF). **No `Affected Customers` prefix.** Overlay only; v2 stays body-free |
| Latest status | Live Jira text (including ADF). **No `Latest status` prefix.** Must not clip |
| Default live table | `processing=all`, newest Jira `updated` first |
| No Teams / no auto-assign / no ranking | Until the dashboard plan is accepted |
| AI proposal | Only after dashboard + missing-ticket fixes |

## What the user asked to fix (2026-08-15 verify)

| # | Ask | Cause found | Fix in the plan |
|---|---|---|---|
| 1 | Show total ticket count | Summaries only have the four category cards | New **All tickets** card |
| 2 | Affected Customers cutoff; do not display the words `Affected Customers` | Prefix + `.cell { overflow: hidden }` + ADF not parsed → `—` | Drop prefix, `adfToText`, wrap |
| 3 | Latest status truncated | Same prefix + clip + ADF | Same as #2 |
| 4 | Candidate missing `BCVE-9108` | **It was fetched** (already processed, updated 2026-08-14). Customer name is `—` so it looks absent. Not in the 14-day set | Keep on Live; show `{MSN Healthcare Solutions - CS1058449}` |
| 5 | No progress ≥14 days should be ~22 (`BCIN-9182`, `BCVE-9312`, …); add a tab | Card is 0: hour rows have no `noProgress14Days`, and those keys have Release `Urgent Research` so open-scope JQL never fetched them. Live Jira stale count (`updated <= -14d` + Affected Customers + not Done) is **28**, not 22 | New **No progress ≥14 days** tab; hydrate stale set; show computed count (do not pad to 22) |
| 6 | What does Unresolved mean? | `processingEvidenceStatus === 'unresolved'` = roster-comment evidence incomplete, **not** Jira status | Relabel to **Processing evidence incomplete** + hint |
| 7 | End-of-day Day dropdown shows all activity | Hour projection has no `summaryArchive`; `/api/summary` dumps all rows/movements | Persist daily JSON; dropdown loads one Shanghai day |

## Stage status

- Plan: `docs/superpowers/plans/2026-08-09-customer-defect-triage-implementation.md`
- Surface plan: `docs/superpowers/plans/2026-08-15-customer-defect-triage-surface-clarity.md` (implemented)
- Dashboard-fix plan: `docs/superpowers/plans/2026-08-15-customer-defect-triage-dashboard-fixes.md` (**next, not implemented**)
- Just closed: **Stage 6** (PR #717 → `d3e33252`)
- In progress: **Stage 7**. Shadow + canary approved. Prod hour driven. **AI proposal / ranking parked.**
- Integration: `codex/customer-defect-triage` (worktree `/Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills` on `codex/customer-defect-triage-s7-surface`)

## Branch + PR

- Integration: `origin/codex/customer-defect-triage` at `9d4a8667`.
- Stage 6: PR #717 — MERGED (fast-forward).
- Sealed skeleton: `11d7a013`. Do not amend. Do not rewrite sealed shadow/canary or `promoted.json`.
- Live work: `codex/customer-defect-triage-s7-surface` at **`46f572ad`** (docs handoff). Hour code is **`0d151d4d`** (tree `2ddecbe3`). No PR.

## Environment & ports

- Hour page: http://127.0.0.1:4319/ — PID **71173**, `0.0.0.0:4319`, reads `runtime/hours/run-2026-08-15T13/projection.json`. Log `/tmp/qa-skills-customer-defect-triage-hour-T13.log`. Restart after `scripts/lib/**/*.mjs` edits.
- Knowledge dashboard: :4318.
- Production root: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage`.
- New promoted file (do not overwrite sealed): `runtime/version-bundles/promoted-0d151d4d.json` SHA-256 `33c8c0fa…`.

## Production hour `run-2026-08-15T13` (reviewed, blocked for dashboard)

- 25 open-scope keys. Completeness `incomplete`. `notified: false`. No ranking, no Assign, no Teams.
- Escalated: `BCDA-10857`, `BCDA-10877`, `BCFR-5847`, `BCED-6968`.
- Already processed (not escalated): `BCIN-9114`, `BCDA-10845`, `BCVE-9416`, **`BCVE-9108`**.
- `BCVE-9108` Jira: To Do, unscheduled, Affected Customers ADF `{MSN Healthcare Solutions - CS1058449}`, updated 2026-08-14.
- Not fetched (scheduled `Urgent Research`, not escalated): **`BCIN-9182`**, **`BCVE-9312`**, and the rest of the 28 stale-`updated` keys.
- Stale Jira list (28): `BCVE-8356`, `BCIN-8071`, `BCIN-8820`, `BCIN-9114`, `BCED-6369`, `BCED-6150`, `BCED-4896`, `BCED-4712`, `BCED-3920`, `BCED-4028`, `BCVE-8656`, `BCIN-3843`, `BCIN-8640`, `BCIN-8847`, `BCED-3991`, `BCVE-8195`, `BCVE-9510`, `BCVE-9252`, `BCFR-4734`, `BCED-6534`, `BCIN-8105`, `BCVE-9337`, `BCVE-8790`, `BCED-6647`, `BCFR-3853`, `BCVE-9312`, `BCFR-4530`, `BCIN-9182`.

## Done (with evidence)

- [x] Stage 6, 7.1–7.4, shadow, canary.
- [x] Surface + eligibility + ingest wiring. Candidate `0d151d4d`. Fresh A1–A5 green under `gates/stage-7/candidates/0d151d4d…/`.
- [x] Prod hour `run-2026-08-15T13` on :4319. User reviewed and filed the dashboard defects above.
- [x] Dashboard-fix plan written. Ranking parked.

## Remaining (ordered)

**This next session (dashboard plan — implement after user accepts the decisions table)**

- [ ] Implement `docs/superpowers/plans/2026-08-15-customer-defect-triage-dashboard-fixes.md` TDD, parent orchestrator, `implementer` slices.
- [ ] Rebuild the hour projection / re-ingest stale keys. Restart :4319. Capture E1–E5.
- [ ] Stop for `xuyin` to confirm totals, `BCVE-9108` name, no-progress tab, summary Day, Unresolved copy.

**Only after that yes**

- [ ] `--proposal-needed` / AI ranking for still-eligible tickets.
- [ ] Rollback / Jenkins / `verify-real-rollout` / Stage 7 write-gate / integration PR — if asked.
- [ ] Feishu secret rotation. P5/P2 Stage 5 plan-hash amendment.

## Deviations

- Prod-hour fetch used hour-clock `since`, not 1970 (would have been 909 keys).
- Open-scope 25 is narrower than “all customer defects.” User wants scheduled stale tickets on a new tab, not necessarily all 144 on Live.
- User said 22 stale; Jira `updated <= -14d` is 28. Plan shows the computed set.
- Summary archive was never written by the hour, so the Day dropdown cannot work yet.

## Awaiting human confirmation

- Accept or change the dashboard-fix **Decisions likely to change** (especially: Live stays 25; stale tab hydrates the 28; do not pad to 22).
- After implementation: eyeball E1–E5.
- Then: whether to rank.

## Gotchas & landmines

- Do not edit `docs/handoffs/2026-08-10-customer-defect-triage.md` or the Stage 5 contract.
- Do not mutate sealed shadow/canary or `promoted.json` (`11d7a013`).
- v2 must stay body-free. Customer names are overlay only.
- `Unresolved` ≠ Jira unresolved. Do not “fix” the metric by counting To Do.
- `BCVE-9108` is already on the 25-row board. Do not “add” it twice.
- Parent orchestrator; spawn `implementer` for code. TDD.

## Next command to run

```bash
cd /Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills
# Branch: codex/customer-defect-triage-s7-surface @ 46f572ad
# Plan: docs/superpowers/plans/2026-08-15-customer-defect-triage-dashboard-fixes.md
# Page: http://127.0.0.1:4319/  (PID 71173, hour T13)
# After the user accepts the plan decisions: implement that plan. Do not rank.
```
