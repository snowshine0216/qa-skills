# Handoff — Customer Defect Triage BCSA follow-ups

## Goal

Keep the live `:4319` BCSA overlay honest. Implement the approved plan [docs/superpowers/plans/2026-08-18-customer-defect-triage-processedby-gate.md](../superpowers/plans/2026-08-18-customer-defect-triage-processedby-gate.md): live `processedBy` ingest, live 80% confidence gate, Assign option A (every live QE BCSA-eligible).

Do **not** auto-assign. Do **not** send Teams. Do **not** rewrite sealed Stage 4 five-project `EXACT_SOURCE_PROJECTS` or the sealed 12-name Stage 4 universe. Current assignee **column** stays Jira-as-is. Production output stays at `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage`.

## Stage status

- Plan: `docs/superpowers/plans/2026-08-18-customer-defect-triage-processedby-gate.md` (approved 2026-08-18). Assign product call: **A**.
- Just closed (code + automated gates; eyeball pending hour rebuild): Stages 1–3 on `cdt/live-processedby-gate-s1`.
- Next: hour rebuild + eyeball E1/E2/E3, then ship as v0.17.1.10.
- Remaining after that: none in this plan.
- Integration branch: `cdt/live-processedby-gate`. Implementation currently sits on `cdt/live-processedby-gate-s1` (no formal stage PRs).

## Branch + PR

- Overlay already on `origin/main`: `e3f28e74c` (PR #738), filters `5a6d6310e` v0.17.1.9.
- New work: `cdt/live-processedby-gate` from `origin/main`. Do not keep shipping `cdt/live-filters-and-install`.
- PR: none yet.

## Environment & ports

- Page: http://127.0.0.1:4319/ — `deploy/serve-live.mjs` from the primary checkout. Last verified hour `run-2026-08-18T11-13` (47 rows, 5 BCSA).
- launchd: `com.qa-skills.customer-defect-triage.refresh`, `QA_SKILLS_HOME=/Users/xuyin/Documents/Repository/qa-skills`, `:00`/`:30` Asia/Shanghai.
- After a **GitHub** merge to `main`, launchd does **not** pull git. Sequence: `git -C /Users/xuyin/Documents/Repository/qa-skills pull` **then** restart `serve-live` (or wait for the timer).
- Stage 1 A1/A2:

```bash
npx vitest run skills/customer-defect-triage/scripts/test/owner/processed-by.test.mjs skills/customer-defect-triage/scripts/test/owner/candidate-universe.test.mjs skills/customer-defect-triage/scripts/test/operations/ingest.test.mjs
npx vitest run skills/customer-defect-triage/scripts/test/deploy/refresh-hour.test.mjs
```

## Done (with evidence)

- [x] Overlay on installed `:4319` — BCSA-5409/5391/4944/5184/5302 in `run-2026-08-18T11-13`.
- [x] Project filter matches `project.key` — `?project=BCSA` returns BCSA-5409, BCSA-5391.
- [x] Last-update filter = Asia/Shanghai calendar day of `updatedAt`.
- [x] Filter row: 8 columns desktop, no Category/Processing overlap.
- [x] Plan approved — live 80% gate (overlay only), Assign A, processedBy proof ticket **BCSA-5391**.
- [x] Stage 1–3 code + A1/A2 automated (141 tests). Hour rebuild `run-2026-08-18T12-23`.
- [x] Live proof hour `run-2026-08-18T12-27`: BCSA-5391 processedBy nwang; BCSA-5409 `accepted` nwang @ 0.82. Evidence `docs/handoffs/evidence/cdt-bcsa/s5/`.
- [x] Needs-review regression: human-looked-in HRR (BCFR-5851 / Xiaoning) is Not active triage, Assign off. Bot-only still Needs review. Accepted stays AI proposed.

## Remaining (ordered)

- [ ] Human eyeball of Assign modal on http://127.0.0.1:4319/?view=no-progress&project=BCSA `BCSA-4944` (lists 13). Do **not** submit.
- [ ] Ship: bump VERSION 0.17.1.10, commit/PR `cdt/live-processedby-gate-s1`, merge, `git pull` on primary, restart `:4319`.

## Deviations

- Handoff originally named BCSA-5409 as the processedBy proof. Ning’s comment is on **BCSA-5391**. 5409 is the 80% accept proof.
- All three stages landed on `cdt/live-processedby-gate-s1` (no formal stage PRs).
- Hour `inTriage` is now `eligible || escalated`. Membership `inTriage === true` left the AI proposed card at 0 after accept (and a first eligible-only formula zeroed Escalated). Live overlay only.
- Plan A2 `vitest` of the Playwright spec is invalid; copy assertion was checked under Playwright / view unit tests.

## Awaiting human confirmation

- none

## Gotchas & landmines

- `processedByOf` returns `[]` unless `rosterPolicy.approved`. Raw `loadLiveEligibleRoster` is not enough — use `approveLiveEligibleRoster`.
- `approveEligibleRoster` uses `policy.candidates` as-is when present; do **not** pass the live JSON through sealed `loadEligibleRoster` (throws on 13 names).
- `loadLiveEligibleRoster` requires document-level `projects` to stay the sealed five. BCSA lives only on `issueRestrictions`.
- Stage 7 `operationsHandlers.mjs` must keep the sealed default ingest roster.
- Do not change `decideProposal` / `evaluate-proposals` / stage-trust 0.90 strings. Live gate is `rankOwnership` only.
- launchd does not track GitHub. Restart without `git pull` serves whatever is already on disk.
- Default live view hides stale-only rows. BCSA-4944/5184/5302 are on `?view=no-progress`.

## Next command to run

```bash
# eyeball Assign-to on BCSA-4944 (do not submit), then ship
open 'http://127.0.0.1:4319/?view=no-progress&project=BCSA'
# ship when ready: bump 0.17.1.10 and PR cdt/live-processedby-gate-s1
```
