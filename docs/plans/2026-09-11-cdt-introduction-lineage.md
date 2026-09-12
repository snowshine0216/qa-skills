# Plan: Cross-release introduction lineage + regression-aware spawn

## Context (required)

Live 25.12 tagging showed that `not-in-cohort` cannot store the real introducer. Operator facts: BCIN-6936/6968 ← Feature BCIN-9122 (25.11); BCIN-7558 ← defect DE328107 (25.06); BCFR-4871 is not BCFR-82; BCDA-8065 ← BCDA-6766; BCIN-7723 ← BCIN-3716. Prefer `regression=yes` (7 C in 25.12).

Today `customer-defect-trends-introduction/v1` is `{ key, release, introducedByFeature, decision, gist }`. `accept-introduction --feature` must be in this release’s sidecar; `--feature none` forces `introducedByFeature: null`. Spawn items are `{ key, rcaClass, rcaGist, reportBuild }` — no `regression`, no prior lineage. Escape for YY.MM uses only that month’s report-build C + that month’s stamps (`introductionDefects.mjs` / `buildReleaseCohort`).

## Decisions likely to change (required)

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Lineage home | Campaign root `output/customer-defect-trends/lineage/<KEY>.json` (not under `cohorts/YY.MM/`) | Snapshot-only stamp field | Medium: other releases would miss it after cutover |
| Stamp `source` | Optional object or `null`; v1 files without `source` normalize to `null` on read | Hard v2 bump requiring rewrite of 67 drafts | Low if we normalize |
| `source` shape | `{ kind: feature\|defect\|other, id, release }` — `id` is a string (`BCIN-9122` or `DE328107`); `release` is `YY.MM` or `null` | Jira-key-only id | Low |
| This-cohort Escape | Unchanged: `--feature KEY` / `none` still decide 25.12 N. Lineage does not flip 25.12 Features | Treat cross-release Feature as in-cohort here | High |
| Other-release Escape | `buildReleaseCohort` applies lineage rows whose `source.kind=feature` and `source.id` is in that release’s N — Feature becomes `escape` even if C’s reportBuild calendar differs. T/C findings stay report-build C only | Also add those C to the C count | Medium |
| In-cohort lineage | Accepting `--feature KEY` writes lineage `{ kind: feature, id: KEY, release: YY.MM }` | Require extra `--source-*` | Low |
| Spawn | Inline `regression` and `source` (from lineage). `--regression-only` keeps only `regression===true` | Separate verb | Low |

## Assumptions & open questions (required)

- Remaining four unstamped `regression=yes` C (BCDA-8595, BCDA-9507, BCED-4705, BCED-4942) stay unstamped until the operator says so.
- Automatic acceptance stays off.
- `DE328107` is a legacy defect id (`DE` + digits), not `KEY-N`.
- No live `ingest-cohort 25.11` in this change; 25.11 Escape-from-lineage is proven by unit tests. Operator can ingest 25.11 later.

Open: none that block implementation (operator approved 1+2+3 and cross-release source).

## Out of scope (required)

- Auto-stamp of the remaining 61/4 C
- P1-1 draft-fill of introduction drafts on `project`/`serve`
- Changing T/C ratio to include other-calendar C
- CDA / `proven-introduction-share`
- Overlay RCA class

## Steps

1. Schema: optional `source` on introduction stamps/drafts; shared `validateSource`; v1 without `source` → `null`.
2. New `scripts/lib/introduction/lineage.mjs` + tests: campaign-root lineage I/O.
3. `introductionDefects.mjs` / `buildReleaseCohort`: lineage Feature ids in N → `escape`; do not change report-build C findings.
4. `acceptIntroduction` + CLI `--source-kind/--source-id/--source-release`; in-cohort writes lineage from `--feature`; none writes lineage only when source is non-null. `--feature KEY` still sidecar-bound; source id is not.
5. Spawn: `toDraftItems` adds `regression` + `source`; `tagIntroductions({ regressionOnly })`; `--regression-only`.
6. SKILL.md, agent mirrors, structured-layout `introduction/{...,lineage}`.
7. Live restamp of the six known 25.12 decisions with structured source/lineage.

## Verification (required)

### Automated checks (blocking)

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Schema + lineage I/O | `npx vitest run skills/customer-defect-trends/scripts/test/introduction/schema.test.mjs skills/customer-defect-trends/scripts/test/introduction/lineage.test.mjs` | exit 0; v1 missing source normalizes; DE328107 accepted as defect id; unsafe path rejected |
| A2 | Cross-release Escape | `npx vitest run skills/customer-defect-trends/scripts/test/analytics/releaseCohort.test.mjs skills/customer-defect-trends/scripts/test/introduction/accept.test.mjs` | 25.11 Feature in N becomes `escape` from lineage whose C is calendar 25.12; 25.12 `--feature none` does not mark that 25.12 Feature escape |
| A3 | Spawn + CLI | `npx vitest run skills/customer-defect-trends/scripts/test/introduction/spawnLoad.test.mjs skills/customer-defect-trends/scripts/test/introduction/spawn.test.mjs skills/customer-defect-trends/scripts/test/runtime/cli.test.mjs` | `--regression-only` emits only regression keys; items include `regression` and lineage `source`; parseArgs has the new flags |

### Eyeball checks (human, evidence pre-captured)

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | 25.12 stamps + lineage | `ls` snapshot `cohorts/25.12/introductions/` and campaign `lineage/` | Six stamps; lineage files for 8065, 7723, 6936, 6968, 7558; no lineage for 4871; DE328107 on 7558 | live files (not a screenshot) |
