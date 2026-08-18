# Handoff — Customer Defect Triage BCSA follow-ups

## Goal

Keep the live `:4319` BCSA overlay honest. Overlay ingest + Ning Auth mapping is on main (v0.17.1.7, #738). Filter/date/layout is v0.17.1.9. Two TODOS items are **not** implemented and need a later session.

Do **not** auto-assign. Do **not** send Teams. Do **not** rewrite sealed Stage 1 five-project `EXACT_SOURCE_PROJECTS` or the sealed 12-name Stage 4 universe. Current assignee **column** stays Jira-as-is. Production output stays at `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage`.

## Branch + PR

- Overlay: `origin/main` `e3f28e74c` (PR #738).
- Filters: `cdt/live-filters-and-install` (this worktree) — ship as v0.17.1.9.
- Install checkout: `/Users/xuyin/Documents/Repository/qa-skills` is on **`main`**. launchd `QA_SKILLS_HOME` is that path.

## Environment & ports

- Page: http://127.0.0.1:4319/ — `deploy/serve-live.mjs` from the primary checkout, hour `run-2026-08-18T11-13` (47 rows, 5 BCSA).
- launchd: `com.qa-skills.customer-defect-triage.refresh`, `QA_SKILLS_HOME=/Users/xuyin/Documents/Repository/qa-skills`, `:00`/`:30` Asia/Shanghai.
- After a **GitHub** merge to `main`, launchd does **not** pull git. Restart (or the next `:00`/`:30` tick) only reloads **files already on disk** in that checkout. Sequence: `git -C /Users/xuyin/Documents/Repository/qa-skills pull` **then** restart `serve-live` (or wait for the timer, which re-runs `refresh-and-serve.sh` from that tree).
- Filter tests: `npx vitest run skills/customer-defect-triage/scripts/test/view/query.test.mjs skills/customer-defect-triage/scripts/test/view/page-state.test.mjs skills/customer-defect-triage/scripts/test/view/triage.test.mjs`

## Done (with evidence)

- [x] Overlay on installed `:4319` — BCSA-5409/5391/4944/5184/5302 in `run-2026-08-18T11-13`. Freshness `2026-08-18 11:13:41 CST`.
- [x] Project filter matches `project.key` — `?project=BCSA` returns BCSA-5409, BCSA-5391.
- [x] Last-update filter = Asia/Shanghai calendar day of `updatedAt`.
- [x] Filter row: 8 columns desktop, no Category/Processing overlap.
- [x] launchd home is a checkout that contains the overlay (primary is on `main`).

## Remaining (ordered) — record these; do not implement until the product call

### 1. Ingest `processedBy` for BCSA / nwang

Hour ingest still uses the **sealed Stage 4 roster** (12 QEs, five-project restrictions, **no `nwang`**). Ning comments on BCSA never become `processedBy`, so the board keeps **“No rostered QE comment”** and Assign stays on.

- Cause: `createDefaultIngest()` / `refresh-hour.mjs` load sealed `loadRosterPolicy`. `issueRestrictions` omit `BCSA`; roster has no `nwang`. `processedByOf` returns `[]` with `processingEvidenceStatus: 'complete'`.
- Fix (live overlay only): feed `loadLiveEligibleRoster` (`config/live-eligible-roster.json`, 13 QEs, nwang + BCSA) into hour ingest. Do **not** edit sealed Stage 4 `promoted.json` / `OWNER_UNIVERSE`.
- Tests first: nwang comment on `project: 'BCSA'` must appear in `processedBy`; sealed path stays 12/five.
- Prove on BCSA-5409 after the next hour rebuild.

### 2. Assign eligibility on BCSA — **product call before coding**

Only Ning’s live `issueRestrictions.projects` includes `BCSA`. The ranker’s usual fallback is lizhu. Assigning lizhu (or anyone except nwang) to a BCSA ticket throws `Selected account is not roster-eligible` → HTTP 500. Jira is unchanged. The Assign-to dropdown still lists all 13.

- Evidence: BCSA-4944 / 5184 / 5302 propose lizhu @ 0.40 in `docs/handoffs/evidence/cdt-bcsa/s4/E1-rebuild-summary.json`.
- Decide (do not guess):
  - A) Add `BCSA` to every live candidate’s `issueRestrictions` so a human override can assign anyone, or
  - B) Keep Assign restricted to nwang and stop offering the other 12 on BCSA rows (no 500).
- Ranking stays: Ning owns Auth/login/sec-auth; nwang is AI-proposed only on CSS+domain both-hit.
- Tests first, matching the chosen option. Do not change the Current assignee **column**.

## Deviations

- Filter CSS was copied onto the primary working tree before this PR landed so `:4319` could show it. After v0.17.1.9 is on `origin/main`, `git pull` on primary replaces that copy with the commit.
- Last-update **display** is still `toLocaleString()` (browser local). Filter is Asia/Shanghai. This Mac is CST.

## Awaiting human confirmation

- Product call on Assign eligibility (remaining item 2) before any code.

## Gotchas & landmines

- launchd does not track GitHub. `QA_SKILLS_HOME` must **be** a checkout that has been pulled to the desired `main`. Restart without `git pull` serves whatever was already on disk.
- `refresh-and-serve.sh` uses `$QA_SKILLS_HOME/output/...` for the lockdir. Keep `QA_SKILLS_HOME` on the primary Documents tree.
- Sealed Stage 4 roster stays 12 names / five projects. Live overlay is `LIVE_SOURCE_PROJECTS` + `live-eligible-roster.json` only.
- Default live view hides stale-only rows. BCSA-4944/5184/5302 are on `?view=no-progress`.

## Next command to run

```bash
cd /Users/xuyin/Documents/Repository/qa-skills
git pull origin main
# then restart :4319 (or wait for :00/:30)
# next code session: processedBy (remaining item 1) on a new branch from origin/main
```
