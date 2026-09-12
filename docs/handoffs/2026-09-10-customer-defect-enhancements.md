# Handoff — Customer Defect Trends release cohort

## Goal

Metrics and a Feature details table for a **Jira Release Feature cohort** (`Release[Version Picker] = YY.MM`, five CTC projects, three QA-owner excludes). Escape labels come from human-accepted introduction stamps, not `parent=`. Cross-release **lineage** records the real introducer (Feature / defect / other) so later `YY.MM` analysis can reuse it.

Plans:

- Cohort stages 1–5: [docs/plans/2026-09-10-cdt-release-cohort.md](../plans/2026-09-10-cdt-release-cohort.md) — **on `main`**
- Lineage + regression spawn: [docs/plans/2026-09-11-cdt-introduction-lineage.md](../plans/2026-09-11-cdt-introduction-lineage.md) — **code staged, not committed, no PR**

## Stage status

- Plan (cohort): `docs/plans/2026-09-10-cdt-release-cohort.md`
- Just closed: **Stage 5** (PR #858, squash `ddc4d71b9` on `codex/cdt-release-cohort`; integration → `main` PR #859 squash `52cd9c58c`)
- Next in that five-stage plan: none. All stages landed on `main`.
- Follow-on (this worktree): live 25.12 tagging + cross-release lineage. **All 7 `regression=yes` C are stamped.** 57 of 67 C still unstamped. Do not auto-stamp.
- Integration / worktree: `/Users/xuyin/.codex/worktrees/a2cf/qa-skills` now on **`codex/cdt-introduction-lineage`** (branched from `codex/cdt-release-cohort` / `main` plus lineage + overlay-draft RCA fill)

## Branch + PR

- Branch: `codex/cdt-introduction-lineage` — **no PR yet**
- Code is **staged, uncommitted** (31 files in the last `git add`; plus unstaged `drafts/inbox.md` extras)
- Cohort stages 1–5: already on `main` via #859 (`52cd9c58c`)
- Stage 5 PR: https://github.com/xuyin_mstr/qa-skills/pull/858
- Integration → `main`: https://github.com/xuyin_mstr/qa-skills/pull/859

## Environment & ports

- Manager: http://127.0.0.1:4320/ (`serve` PID **41284** from this worktree). Reads `manager.json` per request; reload after stamps; do not restart unless it is down.
- Production root: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/`
- `CURRENT.json` snapshotId: `2026-09-08T08-05-54-444Z`
- Live CLI (no `--output-dir`) writes that tree
- Jira from primary checkout `.env`; `gh` auth `xuyin_mstr`
- Tests for lineage: `npx vitest run skills/customer-defect-trends/scripts/test/analytics/releaseCohort.test.mjs skills/customer-defect-trends/scripts/test/analytics/introductionDefects.test.mjs skills/customer-defect-trends/scripts/test/introduction/accept.test.mjs skills/customer-defect-trends/scripts/test/introduction/spawnLoad.test.mjs skills/customer-defect-trends/scripts/test/introduction/spawn.test.mjs skills/customer-defect-trends/scripts/test/introduction/schema.test.mjs skills/customer-defect-trends/scripts/test/introduction/lineage.test.mjs skills/customer-defect-trends/scripts/test/runtime/cli.test.mjs skills/customer-defect-trends/scripts/test/analytics/releaseCohortRead.test.mjs` — last run **9 files, 97 tests, exit 0**

## Done (with evidence)

Cohort stages 1–5: already merged (`52cd9c58c` on `main`).

Live 25.12 campaign + lineage (this worktree):

- [x] Sidecar analytics recompute (no Jira recrawl): 24-row `metrics.json`. `delivered-code-churn` **computed 154850**. `proven-introduction-share` **withheld `not-cda-proof`**. Population 942. Backups under `output/customer-defect-trends/verification/metrics-12row-pre-s5-recompute.json` and `manager-pre-s5-recompute.json`. Do not use `.scratch/.../analytics-input-25.12.json` (CQT 18).
- [x] Overlay-draft RCA fill: spawn inlines `drafts/<KEY>.json` `rcaClass`/`rcaGist` when the record overlay is null. Tests in `spawnLoad.test.mjs` / `spawn.test.mjs`.
- [x] `tag-introductions --release 25.12` → 3 batches (25+25+17), `--resume` wrote **67** drafts. Manifest: `spawn/introduction-drafter.json`. Overlay work backed up to `spawn/work-overlay-backup/`.
- [x] Cross-release lineage code: optional stamp `source`; campaign `lineage/<KEY>.json`; `--source-kind/--source-id/--source-release`; `--regression-only`; `buildReleaseCohort` applies lineage Feature ids in that release’s N as **escape** without changing report-build T/C. Plan: `docs/plans/2026-09-11-cdt-introduction-lineage.md`.
- [x] All **7** 25.12 `regression=yes` C stamped. Total **10 / 67** 25.12 stamps. Feature details: **2 escape** (BCDA-6766, BCIN-3716), **29 unresolved**. `changes-with-observed-escapes` **computed 1**.

### 25.12 stamps (`snapshots/.../cohorts/25.12/introductions/`)

| C | 25.12 decision | `source` |
|---|---|---|
| BCDA-8065 | in-cohort **BCDA-6766** | feature BCDA-6766 / 25.12 |
| BCIN-7723 | in-cohort **BCIN-3716** | feature BCIN-3716 / 25.12 |
| BCDA-8595 | none | defect **BCDA-448** / 25.10 (operator) |
| BCDA-9507 | none | defect **DE332316** / 25.08 — intro PR [web-dossier#20507](https://github.com/mstr-kiai/web-dossier/pull/20507) (`:has()` in `_SearchBoxSelector.scss`, merged 2025-08-08) |
| BCED-4705 | none | feature **BI-780** / 25.08 (Monotype → Google fonts) |
| BCED-4942 | none | other **NDE-iframe** / 26.02 (RCA; medium confidence — no Feature key; Jira parent BI-25 is 26.06 tech-debt) |
| BCIN-6936 | none | feature **BCIN-9122** / 25.11 |
| BCIN-6968 | none | feature **BCIN-9122** / 25.11 |
| BCIN-7558 | none | defect **DE328107** / 25.06 |
| BCFR-4871 | none | `source: null` (not BCFR-82; introducer unknown) |

### Campaign lineage (`output/customer-defect-trends/lineage/`, 13 files)

Same 9 C with non-null source, plus test/sibling tickets sharing the `:has()` intro (not 25.12 C, so no 25.12 stamp):

| Key | Calendar / note | source |
|---|---|---|
| QAC-500 | not in Trends records | DE332316 / 25.08 |
| BCDA-8344 | report-build 25.08 | DE332316 / 25.08 |
| BCDA-8580 | report-build 25.09, regression | DE332316 / 25.08 |
| BCDA-8020 | report-build 25.09 | DE332316 / 25.08 |

25.11 dry-run with live lineage: Feature **BCIN-9122** → `escape` even though those C are report-build 25.12.

## Remaining (ordered)

- [ ] **Commit + PR** `codex/cdt-introduction-lineage` (overlay-fill + lineage + SKILL/agent/layout). None yet.
- [ ] Remaining **57 / 67** 25.12 C unstamped (all non-regression). Drafts are almost all `not-in-cohort` with **0 unresolved** from the drafter — treat as aggressive. Do not auto-stamp.
- [ ] Optional: `ingest-cohort --release 25.11` (~30 min live Jira/`gh`) so `:4320` can show 25.11 N with BCIN-9122 escape from lineage. Code path is already wired; no 25.11 sidecar on disk today.
- [ ] Optional: tighten BCED-4942 source if a 26.02 Feature/PR for the NDE iframe is found (today `other NDE-iframe`).
- [ ] Optional P1s: introduction draft-fill on `project`/`serve` (P1-1); resume error surfacing (P1-2); gist sanitize on `--resume` (P1-3).

## After all stages — tagging + dashboard

Stamps refresh Feature details Escape. Lineage is C-keyed at campaign root (not under `cohorts/YY.MM/`).

```bash
bash skills/customer-defect-trends/scripts/run.sh accept-introduction --release 25.12 --key KEY --feature FEATURE
bash skills/customer-defect-trends/scripts/run.sh accept-introduction --release 25.12 --key KEY --feature none \
  --source-kind feature --source-id BCIN-9122 --source-release 25.11
bash skills/customer-defect-trends/scripts/run.sh tag-introductions --release 25.11 --regression-only
open http://127.0.0.1:4320/
```

`--feature KEY` must be in that release’s sidecar. `--source-*` is not sidecar-bound (`DE*` ids allowed for `kind: defect`). In-cohort writes lineage from that Feature. `--feature none` writes lineage only when source is non-null. Automatic acceptance stays off.

### What good looks like on `/`

- 25.12: BCDA-6766 and BCIN-3716 `escape`; leftover Features `unresolved` until the other 57 C are decided.
- 24 metric rows; churn 154850; `proven-introduction-share` withheld `not-cda-proof`; population 942; caption `Jira Release 25.12 · 31 features`.
- After a future 25.11 ingest: BCIN-9122 `escape` from lineage, without counting 25.12 report-build C in 25.11 T/C.

### Do not

- Auto-stamp the remaining 57 drafts.
- Recrawl Jira just to refresh `/` (`ingest-cohort` is the only Jira/`gh` caller).
- Pass `--output-dir` unless you mean a throwaway tree.
- Use `.scratch/.../analytics-input-25.12.json` (CQT 18).
- Treat `--resume` as acceptance.

## Deviations

- Live metrics rewrite was sidecar `project --analytics-input`, not `ingest-cohort`.
- Grok XML enum rejected `customer-defect-trends-introduction-drafter`; dispatch used `general-purpose`. Tasks ~95k; children read `spawn/tasks/introduction-batch-00N.txt`.
- Drafters emitted **0 unresolved** for 67 C; operator then rejected several in-cohort matches.
- Overlay `spawn/work/batch-00N.json` overwritten; backup `spawn/work-overlay-backup/`.
- BCED-4942 source is `other NDE-iframe` / 26.02 because no Feature key was found (parent BI-25 is 26.06 tech-debt).
- Lineage files for QAC-500 / BCDA-8344 / BCDA-8580 / BCDA-8020 were written with `writeLineage` (those keys are not 25.12 C, so no `accept-introduction`).

## Awaiting human confirmation

- Remaining 57 non-regression 25.12 drafts (`not-in-cohort` vs a real 25.12 Feature).
- BCED-4942 `NDE-iframe` / 26.02 source (medium).
- Whether to ingest 25.11 live so the dashboard shows lineage Escape.

## Gotchas & landmines

- `ingest-cohort` is the Jira/`gh` caller; `project` stays Jira-free. Re-ingest **re-applies** existing stamps and now also **lineage**.
- **P1-1:** `--resume` does not rebuild `manager.json`; Escape on `/` stays unresolved until stamp.
- **P1-2 / P1-3:** resume can swallow extra-key JSON and can persist dirty gists; accept still rejects dirty gist.
- Drafts never produce `no-known-escape`. Analytics use stamps + lineage Feature ids in N.
- Untagged C `couldBelong` every Feature → leftover untagged keeps others `unresolved`.
- `writeLineage` rejects `source: null` (no file for BCFR-4871).
- Spawn named agent: Grok XML enum cannot select `customer-defect-trends-introduction-drafter`; use `general-purpose` with the contract.
- Live 25.12 harvest: 30/31 captured; only `BCDA-2867` is `—`.
- Untracked `.scratch/` and `knowledge/sources/cqt-feature-qa/jira/` are not this workstream.

## Next command to run

```
git -C /Users/xuyin/.codex/worktrees/a2cf/qa-skills status -sb
```

Then commit the staged lineage/overlay-fill diff on `codex/cdt-introduction-lineage` and open a PR (or continue stamping the remaining 57 C). Do not auto-stamp. Reload http://127.0.0.1:4320/ after any accept.

## Follow-up implementation — 2026-09-11

The approved seven-stage follow-up in `.scratch/customer-defect-enhancements/followup-2026-09-11/enhancement-plan-draft.md` is implemented in the working tree. No commit, push, PR, automatic introduction acceptance, or prototype edit was performed.

### Published release bundles

- 25.11 current bundle `3fcf503819d4752bbb87ce60`: full inventory, 19 Features, 176 child Defects, 5 report-build customer records, 334 captured PR receipts.
- 25.08 current bundle `a715278a7ebffd9296497a03`: full inventory, 8 Features, 67 child Defects, 5 report-build customer records, 133 captured PR receipts.
- Dedicated Stage 4–6 artifacts are typed `not-collected` in these live bundles. Raw defect-family input is not published as analyzed findings. A later evidence acquisition can publish those optional artifacts without relabelling another release's metrics.

### Verification

- CDT unit/integration/browser-unit union: 203 files, 1,255 tests passed.
- Frozen qa-browser-test coverage-contract compatibility: 40 files, 706 tests passed.
- Chromium end-to-end: 49 tests passed at desktop/mobile sizes, including release switching, unknown state, metric members, keyboard behavior, and preserved quantitative panels.
- S7 migration/refresh/review/classification: 37 files, 143 tests passed.
- `git diff --check` passed; touched CDT modules remain below 200 lines.
- Final review hardening covers schema-v2 source hashes with legacy-v1 reads, null/missing artifact rejection, expected-PR/receipt reconciliation, canonical v3 completion semantics, conflicting duplicate attempt IDs, and deep ledger immutability.
- Repository-wide `npm test` remains red only on unrelated existing qa-browser-test state: the qbt ratchet flags `review/reviewPromptBuilder.mjs` growth, while several fixture tests fail copying a mutable temporary `.git/objects` tree. Preserve those files for their owner; do not ratchet them as part of this follow-up.

### Evidence roots

- Browser: `/Users/xuyin/Documents/Repository/qa-skills/output/playwright/customer-defect-trends-followup/`
- Stage packets: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/verification/followup/`
- Live snapshot: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/snapshots/2026-09-08T08-05-54-444Z/`
