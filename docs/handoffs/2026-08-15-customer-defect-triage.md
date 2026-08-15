# Handoff — Customer Defect Triage

## Goal

Implement the approved [Customer Defect Triage Page Design](../superpowers/specs/2026-08-09-customer-defect-triage-page-design.md) through the test-first [implementation plan](../superpowers/plans/2026-08-09-customer-defect-triage-implementation.md), preserving Stage 1→7 gates and the production model boundary.

## Acceleration directive — start here in every session

**This session drove the real production hour. Stop until `xuyin` verifies it.** Do not start rollback, Jenkins, ranking spawn, Assign, Teams/Feishu, or Stage 7 close-out unless the user asks after that verify.

## Locked user rules (2026-08-15) — do not re-litigate

These override Wayfinder #679 (which was escalated-**and**-unscheduled only) and the earlier Yes/No Affected Customers decision.

| Rule | Meaning | Code today |
|---|---|---|
| Escalated ⇒ no human **or** AI assign | `BCFR-5847` (escalated, scheduled) is the same class as `BCDA-10877` | `decideProposal`: any `escalated === true` → `qe_poc_not_applicable_policy_exception` |
| Rostered QE comments ⇒ not proposal-eligible | `BCDA-10857` already processed by sxiong + miyan | `alreadyProcessed` → `not_proposal_eligible` |
| Affected Customers | Live Jira field text. Never Yes/No. Presentation overlay only | `presentation.mjs` + row overlay |
| Latest-comment people | Jira `displayName`, never account IDs | overlay + `comment.mjs` |
| Default table | `processing=all`, newest Jira `updated` first | `query.mjs` |
| Moved tickets | Keep origin→current key + current project. Not assignable | `movedOutOfScope` |
| Daily summaries | Last 90 Asia/Shanghai days, past dates immutable | `summaryArchive.mjs` |
| No Teams after canary | This prod hour sent none. Do not send unless asked | `notified: false` on `run-2026-08-15T13` |
| No auto-assign | Assign only after the user names ticket + rostered QE | All 25 Assign buttons disabled this hour |
| Stop small-cohort accuracy | Prod hour is the testimony | — |

Unscheduled **and not** escalated **and** no rostered QE comment remains the only proposal-eligible path. Ranking was **not** run this hour (`--proposal-needed` omitted). Eligible tickets show `No proposal`.

## Stage status

- Plan: `docs/superpowers/plans/2026-08-09-customer-defect-triage-implementation.md`
- Surface plan: `docs/superpowers/plans/2026-08-15-customer-defect-triage-surface-clarity.md` (implemented; user approved the page)
- Just closed: **Stage 6** (PR #717, fast-forwarded into `codex/customer-defect-triage` as `d3e33252`)
- In progress: **Stage 7 — Hourly orchestration, completeness, retention, and real cutover**
  - Milestone: "Jenkins launches an idempotent outer-orchestrated `run-once` every hour while launchd independently supervises `serve`; incomplete/redacted candidates never publish or notify; exact retention holds apply; and immutable real shadow, canary, exercised rollback, and cutover evidence receive four separate approvals on one exact promoted cohort."
  - Task 7.5 shadow: done, `xuyin` approved.
  - Task 7.5 canary: done, `xuyin` approved, authorized delivery window used.
  - **Prod hour for user verify: driven. Awaiting `xuyin` eyeball.**
- After verify: later session does rollback (if asked), Jenkins receipts, `verify-real-rollout`, write-gate / require-gate Stage 7, `stage-done`, integration→base PR (open, do not merge).
- Integration branch: `codex/customer-defect-triage` (worktree kept at `/Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills`, checked out as `codex/customer-defect-triage-s7-surface`)

## Branch + PR

- Integration: `origin/codex/customer-defect-triage` at `9d4a8667`.
- Stage 6: PR #717 https://github.com/xuyin_mstr/qa-skills/pull/717 — MERGED (fast-forward).
- Sealed Stage 7 skeleton: `codex/customer-defect-triage-s7` at `11d7a013` (tree `5f0204e6`). Do not amend it. Do not rewrite sealed shadow/canary.
- Live work: `codex/customer-defect-triage-s7-surface` at **`0d151d4d`** (tree `2ddecbe3`). Parent of that commit is `2d76a8d1` (surface + ingest wiring). No PR.

## Environment & ports

- Node: v25.8.1. nvm, not brew.
- Hour page: http://127.0.0.1:4319/ or http://HANM8031-B.local:4319/ — injected serve **PID 71173**, bind `0.0.0.0:4319`, reads `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/runtime/hours/run-2026-08-15T13/projection.json`. Log: `/tmp/qa-skills-customer-defect-triage-hour-T13.log`. **Not** launchd, **not** last-known-good. Restart after editing `scripts/lib/**/*.mjs`.
- Previous accuracy projection is untouched at `runtime/accuracy/cohort-in-triage-7/projection.json`.
- Knowledge dashboard: http://127.0.0.1:4318/.
- Only production root: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage`.
- Jira creds from primary-checkout `.env` via `lib/env.mjs`.
- Sealed `promoted.json` for `11d7a013` is still `runtime/version-bundles/promoted.json` mode `0444` hash `83e51ef8…`. Do not overwrite it.
- New candidate bundle: `runtime/version-bundles/promoted-0d151d4d.json` file SHA-256 `33c8c0faac59e8956338397b5057731e7348c4134b948e80594d19e623f188f6`. Nested `versionBundleId` `ea48db7f…`.

## Production hour `run-2026-08-15T13` (awaiting verify)

- Clock `2026-08-15T05:16:34.906Z` (Shanghai 13:16). Candidate `0d151d4d`.
- `runCli(['run-once', '--output-dir', production-root, '--run-id', 'run-2026-08-15T13'])` with injected concurrency-4 fetch. **No** `--proposal-needed`. **No** Teams/Feishu. **No** Jira assign.
- Completeness: `incomplete`. `notified: false`. Lease released.
- Fetch: 25 live open-scope issues (changed-since = hour clock, not 1970). 25 v2 records under `runtime/source/` with **zero** `displayName` / `bodyText` / `affectedCustomersText`.
- Ledger: 8 ineligible decisions, 17 eligible fingerprints reserved but not spawned.
  - Escalated (policy exception, Assign off): `BCDA-10857`, `BCDA-10877`, `BCFR-5847`, `BCED-6968`.
  - Already processed (not escalated): `BCIN-9114`, `BCDA-10845`, `BCVE-9416`, `BCVE-9108`. (`BCDA-10857` is both escalated and processed; escalated wins.)
  - Eligible, not ranked: 17 keys including `BCIN-8640`, `BCED-6647`, `BCED-6593`. They are unscheduled + not escalated + no rostered QE, but Stage 1 `inTriage` is false (not support-only), so the page labels them Not active triage and keeps Assign off.
- Artifacts:
  - `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/runs/run-2026-08-15T13/{state,report,phase-manifest}.json`
  - `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/runtime/hours/run-2026-08-15T13/{projection,hour-summary}.json`
  - `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/runtime/source/*.json`
- Eyeball shots: `docs/handoffs/evidence/s7/hour/E1-default-25.png`, `E2-escalated.png`, `E3-mobile.png`. Also `output/playwright/customer-defect-triage-hour-t13/`.
- Canary delivery files under `gates/stage-7/rollout/real/canary/delivery/` were **not** rewritten (still `0400` from 09:45).

## Fresh A1–A5 (candidate `0d151d4d`)

Written under `gates/stage-7/candidates/0d151d4d2e4cd6972639ce97fdf044ea807fd198/automated/A{1-5}/result.json`. All green, residual 0, bound to this commit/tree. The sealed `11d7a013` automated A1–A5 files at `gates/stage-7/automated/A*` were left `0400` untouched.

## Done (with evidence)

- [x] Stage 6 closed (PR #717, `d3e33252`).
- [x] Tasks 7.1–7.4 merged. Production A1–A5 green on `11d7a013`.
- [x] Shadow hour + `xuyin` approval `e4e66633…`.
- [x] Canary hour + authorized Teams/Feishu + `xuyin` approval `355d0690…`.
- [x] Surface-clarity Stages 1–3 + eligibility override on `s7-surface`.
- [x] Prod-run wiring landed: ingest hydrate, live `escalated`/`alreadyProcessed`, skip spawn for ineligible, `runtimeFor.now`, calibration flag, completeness/metrics terminal `not_proposal_eligible`, classify any-escalated + processed. Tests: ingest/operations/proposal/completeness/view 219/219 in the pre-commit suite.
- [x] New candidate `0d151d4d` / tree `2ddecbe3`. Follow-up `2d76a8d1` is the wiring parent.
- [x] Fresh A1–A5 green on `0d151d4d`. New promoted file `promoted-0d151d4d.json` `33c8c0fa…`.
- [x] Real production hour `run-2026-08-15T13`: fetch 25, skip 8 ineligible, 17 eligible not ranked, `notified: false`, no Assign, no Teams. Page on :4319.

## Remaining (ordered)

**This session is stopped for `xuyin` verify**

- [ ] Eyeball http://127.0.0.1:4319/ (hour `run-2026-08-15T13`): fetch happened, escalated/already-processed skipped, eligible not ranked, no surprise assign, no Teams.
- [ ] If the page/hour is wrong, say what to change. Do not assume ranking or Assign next.

**Later session (after the user verifies)**

- [ ] Ranking spawn (`--proposal-needed`) only after the user wants analysis of the 17 eligible keys.
- [ ] Rollback rehearsal + approval — only if the user asks.
- [ ] Jenkins HTTPS job when the user supplies the trigger.
- [ ] `verify-real-rollout`, E1 dossier, `write-gate --stage 7`, `require-gate --stage 7`, `stage-done`.
- [ ] Open the final integration→base PR. Do not merge it.
- [ ] Install launchd `serve` only after the candidate is at `QA_SKILLS_HOME`.
- [ ] P5/P2 plan-hash amendment: Stage 5 contract file is `2fed4241…`; plan still expects `63d5aa41…`. Do not revert the contract.
- [ ] Rotate the Feishu app secret that leaked in a Lark SDK axios error during canary.

## Deviations

- User sequence is **shadow → canary → prod run for verify**. Rollback is parked.
- Escalated-only assign ban widens Wayfinder #679.
- First-hour `changed-since` is the hour clock, not epoch. Epoch would have hydrated 909 historical keys.
- Fresh A1–A5 live under `gates/stage-7/candidates/0d151d4d…/` so sealed `11d7a013` automated results stay `0400`.
- New promoted bundle is `promoted-0d151d4d.json`, not a rewrite of sealed `promoted.json`.
- Completeness stayed `incomplete` (no trace/dispatch/receipt pack). That is why `notified` stayed false.
- Eligible tickets were not ranked this hour. Stage 1 `inTriage` still requires support-only, so those 17 are Not active triage on the page even though they are proposal-eligible.
- Feishu canary used native `fetch`, not `lib/feishu/client.mjs`.
- Stage PRs fast-forward into `codex/customer-defect-triage`, never squash.

## Awaiting human confirmation

- Eyeball of production hour `run-2026-08-15T13` (fetch / skip-ineligible / no ranking spawn / no surprise assign / no Teams).
- After that: whether to rank the 17 eligible keys, start rollback, Jenkins, or Stage 7 close-out.
- Ticket+QE if they ever want one Assign click on a still-eligible row.

## Gotchas & landmines

- Do not edit `docs/handoffs/2026-08-10-customer-defect-triage.md` or `docs/design/customer-defect-triage/stage-5-closed-knowledge-sync.md`.
- Do not mutate sealed v1–v8 bytes, `trust-amendments/v8`, or `rollout/real/{shadow,canary}/**` (mode `0400`).
- Do not overwrite `runtime/version-bundles/promoted.json` (`11d7a013`).
- Do not squash-merge into `codex/customer-defect-triage`.
- Authority is `node skills/customer-defect-triage/scripts/stage-trust.mjs require-gate --stage N`.
- Production output only under `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/`.
- Completeness-green `run-once` can set `notified: true` and `releaseOutbox`. Do not force green to publish this hour.
- `createDefaultIngest` loads the Stage 4 approved roster from `gates/stage-4/approvals/final-eligible-roster.json`.
- An empty source cursor must not use 1970 as `since`.
- Parent orchestrator; spawn `implementer` for bounded code. TDD. No axios. No classes with mutable state.

## Next command to run

```bash
cd /Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills
# Branch: codex/customer-defect-triage-s7-surface @ 0d151d4d (tree 2ddecbe3)
# Page: http://127.0.0.1:4319/  (PID 71173, hour run-2026-08-15T13)
# STOP for xuyin verify. Do not assign. Do not rank. Do not send Teams/Feishu.
# Do not rollback. Do not rewrite sealed shadow/canary or 11d7a013 promoted.json.
```
