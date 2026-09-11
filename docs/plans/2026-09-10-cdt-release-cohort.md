# Plan: Jira-Release Feature cohort + Feature details table + majority churn

Operator revision 2026-09-10: keep the JQL census; add a **Feature details** table (summary, filterable release, defects, PR churn); **compute churn once a majority of features have captured diffs**; explain **escape labels**; PR orgs default **`mstr-kiai`**. Other decisions from the previous draft stand.

## Context (required)

Live `:4320` Metrics still come from the CQT 0_Feature catalog (18 pages / 409 child Defects / 67 customer tickets). That census is wrong. N is Jira **Features** on Version-picker release `YY.MM`.

Measured 2026-09-10 (live Jira + snapshot `2026-09-08T08-05-54-444Z`):

```
"Release[Version Picker (single version)]" = {YY.MM}
AND type = Feature
AND project in (
  "BI-Integrations CTC",
  "BI-Modeling Editors CTC",
  "BI-Dashboards CTC",
  "BI-Framework CTC",
  "BI-SecAuth CTC"
)
AND "QA Owner[User Picker (single user)]" not in (
  557058:dc4024d3-c1b5-48d2-9500-d7b2c8094f0f,  -- Mingzhi Zhu
  5adf2f2f2d1bf924e1fbe451,                      -- Yuwei Yang
  5b72cdd67cefaf05bcc3681a                       -- Meijing (Iris) Zhou
)
```

For **25.12**: **31** Features (36 without the QA-owner exclude), **345** Story/Task children, **509** Defect children (T; BCDA-2865 still 98), **67** Trends report-build customer tickets (C), **O = 0**. CQT 18 overlaps 12 of those Features; CQT-only BCVE/BCEN are out because Visualizations/Engine CTC are not in the JQL.

PRs were never harvested. Sample: a few Feature comments carry one `github.com/mstr-kiai/.../pull/N` URL; child-story comments often have none; global `gh search` is noise; `--owner mstr-kiai` plus title `^KEY[;:]` is the fallback in strategyagile.

What we keep: `project --analytics-input` (Jira-free ingest), calendar Features-released + optional churn axis, `parent = KEY` children, `computeAnalytics` volume/T-C/outcomes. Schema churn IDs exist but compute does **not** emit them yet. `project` stays Jira-free; fetch is a new `ingest-cohort` verb.

## Decisions likely to change (required)

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Feature census | Live JQL above, `{YY.MM}` substituted | CQT 0_Feature pages | High |
| Project list | Five CTC names given | Add Visualizations + Engine CTC | Medium |
| QA-owner exclude | Config list of those three accountIds (named in config, not in jira-cli) | No exclude (36) | Low |
| Volume grain | One census row per **Feature** (31 for 25.12) | One row per PR | High |
| T / C | T = 509 Feature-child Defects; C = 67 report-build `YY.MM` | Assignment 25.12; or parent-join C | High |
| Escape labels | Agent **drafts** C→Feature introduction tags from RCA; **human accept** stamps them; Feature `outcome` follows `labelOutcome` | Infer labels with no human stamp; or force `no-known-escape` | High |
| Introduction CLI | New `tag-introductions --release YY.MM` (SPAWN_MANIFEST, same pattern as `draft-overlays`) + `accept-introduction` | Reuse `accept-overlay` rcaClass for this question | Medium: overlay RCA is *why missed*, not *which Feature introduced* |
| PR orgs | **`githubOwners: ["mstr-kiai"]`** default; add an org only when a comment URL names one | Global `gh search` | Low |
| Majority churn | **Compute** `delivered-code-churn` when **>50% of Features in the filtered release** have ≥1 measured PR diff. Sum **only captured** LOC. Uncaptured cells are `—`, not 0. Below majority → withheld `minority-prs-captured` | Withhold until 100%; or treat missing as 0 | Medium |
| Feature details table | New manager section, filterable by Jira Release | Metrics-only | Medium |
| CLI | `ingest-cohort --release YY.MM`; `project` stays Jira-free | Teach `project` to call Jira | High |
| Metrics caption | `Metrics — Jira Release {YY.MM} · {n} features` | Mixed all-release table | Low |
| Calendar Features-released | JQL count per month (25.12 → 31) | Keep CQT 18 | Low |

## Assumptions & open questions (required)

Assumed (operator agreed except as revised above):

- JQL `Release` is calendar `YY.MM`. C stays **report-build** `YY.MM`.
- The three QA-owner excludes and the five-project list are intentional.
- T = 509 includes fat-parent history.
- Story keys in other projects (DOHQ, CLEANUP, …) stay in `parent=` harvest; `gh` stays `--owner mstr-kiai`.
- 25.12 is already past the 90-day mature window.

Open (non-blocking): none that stop Stage 1. Majority threshold 50% is the value to revisit if 25.12 harvest is sparse.

## Out of scope (required)

- Capability / report-filter slice of N
- Planting fixture ratio 4
- CDA / exposure / customer-first as computed rates
- Automatic overlay **or** introduction acceptance (both stay human)
- Treating an accepted introduction tag as CDA (`proven-introduction-share` stays withheld)
- Recrawl of the 942
- `project` calling Jira
- Embedding the three accountIds in `jira-cli`

---

## Escape labels (agent-drafted from RCA, human-stamped)

These are census `outcome` values (`schema.mjs` / `labelOutcome` in `census.mjs`). They answer “did this **released Feature** produce a known **customer** escape?” — not Open/Done, and not “this Feature has QA Defect children” (that is T).

| Label | When it is applied | What it is **not** |
|---|---|---|
| **escape** | ≥1 **accepted** introduction tag: customer defect C was introduced by this Feature | Not T-child count. Not overlay `rcaClass` alone. |
| **no-known-escape** | Window mature **and** every C in the release cohort has an accepted decision, **and** none point at this Feature | Not “we skipped tagging”. Leftover untagged C keeps the Feature **unresolved**. |
| **unresolved** | No accepted decision yet, or some C still `could-belong` | Not a measured 0/31. |
| **immature** | Inside the 90-day window | 25.12 is already past this. |

Overlay **RCA class** (`missed-test`, `spec-gap`, … + `rcaGist`) is a different question: *why QA missed it*. Introduction tagging is *which Feature shipped the bug*. The agent **reads** RCA (and Feature summaries/PRs) to draft the second; it does **not** overwrite `rcaClass`.

### CLI: `tag-introductions`

Same orchestrator pattern as `draft-overlays` (halt on `SPAWN_MANIFEST:`, parent dispatches, `--resume` writes drafts). Automatic acceptance stays **off**.

```bash
bash skills/customer-defect-trends/scripts/run.sh tag-introductions --release 25.12
# prints SPAWN_MANIFEST: …  (batches of C keys, ~25/spawn)
# agent: customer-defect-trends-introduction-drafter
bash skills/customer-defect-trends/scripts/run.sh tag-introductions --release 25.12 --resume
bash skills/customer-defect-trends/scripts/run.sh accept-introduction --release 25.12 --key BCFR-1234 --feature BCIN-157
bash skills/customer-defect-trends/scripts/run.sh accept-introduction --release 25.12 --key BCFR-1234 --feature none
```

Draft JSON per customer key (sanitized, no names/`INC`/`SN`):

```json
{
  "schemaVersion": "customer-defect-trends-introduction/v1",
  "key": "BCFR-1234",
  "release": "25.12",
  "introducedByFeature": "BCIN-157",
  "decision": "in-cohort",
  "gist": "RCA gist plus why this Feature’s change matches."
}
```

`decision` is one of `in-cohort` | `not-in-cohort` | `unresolved`. `introducedByFeature` is a Feature key only when `in-cohort`; otherwise null. `not-in-cohort` means “not introduced by any Feature in this release’s N” — required before any Feature can become `no-known-escape`.

Agent inputs (already sanitized / already ingested): C record overlays (`rcaClass`, `rcaGist`), report-build, the 31 Feature keys+summaries, harvested PRs when Stage 2 exists. Do not call Jira from the child if the spawn task inlined the source (same as overlay-drafter). Parent may fetch Jira into the task like `draft-overlays`.

`accept-introduction` writes `snapshots/<id>/cohorts/25.12/introductions/<KEY>.json` (or a stamped map) and rebuilds manager.json. Drafts fill the Feature details **Escape** column until stamp; stamped wins. This is **not** CDA: `proven-introduction-share` stays withheld.

Relabel after accept:

- Feature with ≥1 accepted `in-cohort` C → `outcome: escape`
- Feature with zero such C **and** every C in the cohort accepted (`in-cohort` or `not-in-cohort`) → `no-known-escape`
- Otherwise → `unresolved`

`changes-with-observed-escapes` becomes **computed** once the census has a non-empty mature N with those outcomes (no longer all-unresolved). Until the 67 are fully decided, withheld stays correct.

---

## Feature details table (new dashboard section)

Place it on manager `/` under Metrics. One row per Feature in the **filtered release**.

| Column | Source | Notes |
|---|---|---|
| Key | Jira Feature key | Button → existing issue drawer |
| Summary | Jira `summary` at ingest (sanitized; no customer names) | Truncate in the cell; full in the drawer |
| Release | Jira Version picker `YY.MM` | **Filter** (chips or select). Default = ingest `--release`. Changing the filter subsets rows; Metrics caption follows the filter when one release is selected |
| Escape | Census `outcome` after accepted introduction tags; drafts shown until stamp | Glossary in the caption. Click → tagged C keys |
| Defects | Count of `parent = KEY AND type = Defect` | Click → Keys list of those T ids (not the 67 C unless they coincide) |
| PRs | Count of harvested PRs (`mstr-kiai`) | Click → URL list; 0 is “none found”, allowed |
| Code churn | Sum of measured PR LOC for that Feature | Number, or **—** if no diff. **Never 0** for “not found” |

Caption: `Feature details — Jira Release {YY.MM} · {shown}/{n} features · churn from {k}/{shown} with diffs (majority {yes/no})`.

No customer names, no `INC`/`SN`. Same snapshot pin as Metrics.

---

## How each dashboard metric is fulfilled

After harvest for `--release 25.12`: N=31, T=509, C=67, O=0, PRs = harvested `mstr-kiai` set.

| Metric | 25.12 | Rule |
|---|---|---|
| released-change-volume | **computed 31** | Feature JQL |
| test-customer-defect-ratio | **computed 509/67 ≈ 7.60** | T/C |
| observed-escape-share | **computed 67/576 ≈ 0.116** | C/(T+C−O) |
| known-before-release-escape-share | **computed 0** (O/C) | Formula, not “QA found them first” |
| customer-first-discovery-share | **deferred** | Policy |
| changes-with-observed-escapes | **withheld** until introduction tags are accepted; then **computed** (escaped Features / 31) | Not 0/31 while untagged |
| customer-defect-burden-per-100-changes | **withheld** until C is linked via accepted tags | Same |
| time-to-first-observed-customer-escape | **withheld** | No C↔N link |
| exposure-normalized-incident-rate | **withheld** `unknown-exposure` | No usage |
| proven-introduction-share | **withheld / not-evaluable** | Accepted tags ≠ CDA proof |
| direct-rework | **computed 0** if all `category: feature` | Repair tags |
| delivered-code-churn | **computed iff majority** of Features have ≥1 measured diff; else **withheld** `minority-prs-captured` | Sum captured only; missingness = Features with `—` |
| relative-delivered-churn | Same majority gate | Needs predecessor LOC |
| development-activity-churn / change-spread / late-change-share / repeated-modification-share | withheld until defined+diffs | Same missingness style |
| coverage / revalidation / yield / infra-fail | withheld | Plan/execution inputs; CQT XMind may feed **coverage later**, never N |

Calendar: Features-released **31** at 25.12. Churn LOC point for a month only if that month’s Features pass the majority gate; otherwise omit the point (break the line), do not plot 0.

---

## Stages (required for multi-stage work)

**Integration branch:** `codex/cdt-release-cohort` off `main` (reuse current worktree if we keep `--analytics-input` / trend SVG). Sub-branches `-s1` …

### Stage 1 — JQL census + Defects + Metrics caption + Feature details skeleton

**Milestone:** `--release 25.12` shows Metrics caption **Jira Release 25.12**, volume **31**, T/C **509/67**, overlay **942**, and a Feature details table of 31 rows (summary, release, escape=unresolved, defect counts) filterable by release. Churn/PR columns are `—` / 0 found.

**Branch:** `codex/cdt-release-cohort-s1`

**Files touched:** `config/release-cohort.json`; `scripts/lib/analytics/releaseCohort.mjs` + `releaseCohortRead.mjs` + tests; `cli.mjs` / `cliDispatch.mjs`; `SKILL.md`; `static/render-metrics.mjs`; new `static/render-feature-details.mjs` + `scripts/lib/projection` row builder; `structured-layout.md`.

**Work:**

- Config: projects, fields, exclude accountIds with names, `githubOwners: ["mstr-kiai"]`.
- `featureJql(release)` only accepts `YY.MM`.
- Fetch via `searchJqlPages` (injected adapter in tests).
- `buildReleaseCohort`: Feature census unresolved; T from Defect children; C from snapshot `reportBuild`.
- Verb `ingest-cohort --release 25.12`: write analytics + `cohorts/25.12/features.json` (key, summary, release, defectKeys, outcome). Then `writeManagerProjection`. No 942 recrawl. `project` remains Jira-free.
- Metrics caption specialized to the release.
- Feature details table from `projection.features` (or `analytics.census.changes` + sidecar). Release filter chips from distinct `release` values present.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | JQL + cohort builder | `npx vitest run skills/customer-defect-trends/scripts/test/analytics/releaseCohort.test.mjs` | exit 0; volume 2 in fixture; ratio ≠ 4; every change `outcome: unresolved` |
| A2 | ingest-cohort CLI | `npx vitest run skills/customer-defect-trends/scripts/test/runtime/cli.test.mjs` | exit 0; snapshotId unchanged; volume from fixture features |
| A3 | Metrics caption + details table | `npx vitest run skills/customer-defect-trends/scripts/test/browser/render-metrics.test.mjs skills/customer-defect-trends/scripts/test/browser/render-feature-details.test.mjs` | caption has `Jira Release 25.12`; table has Key/Summary/Release/Escape/Defects; glossary mentions unresolved ≠ no-known-escape |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Metrics | http://127.0.0.1:4320/ after live ingest | Caption 25.12; volume 31; 509/67; not 18 or 4 | `output/playwright/customer-defect-trends-release-cohort/s1-metrics.png` |
| E2 | Feature details | same page, filter 25.12 | 31 rows; summaries present; escape unresolved; defect counts (BCDA-2865 large); churn `—` | `s1-features.png` |
| E3 | Strip | header | Population 942 | E1 header |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Caption specializes 25.12 | A3, E1 |
| Volume 31 / T/C 509/67 | A1, A2, E1 |
| Details table lists Features with summary, release, defects, escape | A3, E2 |
| Overlay 942 | E3 |

### Stage 2 — Story/PR harvest (`mstr-kiai`)

**Milestone:** Each Feature sidecar lists Story/Task children and PR URLs (empty allowed). Details table PR column is a count, not invented churn.

**Branch:** `codex/cdt-release-cohort-s2`

**Files touched:** `scripts/lib/analytics/prDiscovery.mjs` + tests; ingest-cohort; `snapshots/<id>/cohorts/25.12/prs.json`.

**Work:** strategyagile: `parent = FEATURE`; comments on Feature and each Story/Task; fallback `gh search prs "<KEY>" --owner mstr-kiai` with `^KEY[;:]`. De-dupe repo+number. Persist. No `gh pr diff` yet.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Title filter | `npx vitest run skills/customer-defect-trends/scripts/test/analytics/prDiscovery.test.mjs` | keeps `BCIN-157; foo`; drops `BCIN-9779; …`; owner mstr-kiai |
| A2 | No comments → `prs: []` | same | empty array, not throw |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Sidecar + PR column | `cohorts/25.12/prs.json` and Feature details | 31 keys; some PR counts 0; churn still `—` | path + `s2-features.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| PRs from comments then mstr-kiai gh | A1, E1 |
| Empty harvest is 0 PRs, not 0 LOC | A2, E1 |

### Stage 3 — Diffs, majority churn, calendar 31, details churn column

**Milestone:** If captured-diff Features / 31 > 0.5, `delivered-code-churn` is **computed** (sum of captured LOC) with missingness listing the rest; else withheld `minority-prs-captured`. Details churn cells are numbers or `—`. Calendar 25.12 Features-released = **31**. Churn line only if that month passes majority; else omitted.

**Branch:** `codex/cdt-release-cohort-s3`

**Files touched:** churn consumers; `compute.mjs` (emit churn metrics); `deliveryCalendar.mjs`; Feature details renderer; trend tests.

**Work:** `gh pr diff` / file stats → `measureDeliveredChurn` per PR, sum per Feature. Majority helper is pure: `{ captured, n, majority, loc }`. Uncaptured contribute `—`, never 0, to both the table and the calendar. Metrics caption notes `k/n features with diffs`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Majority helper | `npx vitest run skills/customer-defect-trends/scripts/test/analytics/churnMajority.test.mjs` | 16/31 → compute; 15/31 → withheld; missing not added as 0 |
| A2 | Trend null vs number | `npx vitest run skills/customer-defect-trends/scripts/test/browser/trend-delivery.test.mjs` | null omits point; 1234 uses churn axis |
| A3 | Calendar 25.12 = 31 | `npx vitest run skills/customer-defect-trends/scripts/test/projection/deliveryCalendar.test.mjs` | featuresReleased 31 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Details churn column | `/` Feature details | Mix of LOC and `—`; no silent 0 for empty harvest | `s3-features.png` |
| E2 | Metrics + trend | `/` | Volume 31; churn computed or withheld with `k/n`; 25.12 feature point 31; LOC axis only if majority | `s3-metrics.png`, `s3-trend.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Majority gate | A1, E2 |
| `—` ≠ 0 | A1, E1 |
| 25.12 features released 31 | A3, E2 |

### Stage 4 — Introduction tagging CLI (RCA → Feature)

**Milestone:** `tag-introductions --release 25.12` emits `SPAWN_MANIFEST:`; `--resume` writes drafts; `accept-introduction` stamps C→Feature (or `none`); Feature details Escape updates; `changes-with-observed-escapes` is no longer a blanket 0/31.

**Branch:** `codex/cdt-release-cohort-s4`

**Files touched:** `scripts/lib/introduction/{schema,spawn,spawnTask,accept,draftSchema}.mjs` + tests; `.github/agents/customer-defect-trends-introduction-drafter.agent.md` (+ `.claude` / `.codex` mirrors); `cli.mjs` / `cliDispatch.mjs`; `SKILL.md`; Feature details renderer; `buildReleaseCohort` relabel.

**Work:**

- Spawn manifest batches the 67 C keys with inlined sanitized RCA + the 31 Feature rows (and PR URLs if present). Child writes only `args.output_file`.
- `--resume` validates `introduction/v1` drafts under `drafts/introductions/<KEY>.json` (or cohort drafts dir).
- `accept-introduction` is human; rejects a gist that still matches the sanitizer; does not write Jira.
- Relabel Features via `labelOutcome` using accepted links as `linked` customer defects and untagged C as `couldBelong`.
- Fixture path uses `--jira-fixture` / planted RCA gists so tests never hit live Jira.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | usage + parseArgs | `npx vitest run skills/customer-defect-trends/scripts/test/runtime/cli.test.mjs` | `tag-introductions` and `accept-introduction` listed; `--resume` path |
| A2 | Draft schema + relabel | `npx vitest run skills/customer-defect-trends/scripts/test/introduction/accept.test.mjs skills/customer-defect-trends/scripts/test/analytics/releaseCohort.test.mjs` | in-cohort stamp → Feature `escape`; all C `not-in-cohort` → `no-known-escape`; leftover untagged → `unresolved`; no auto-accept |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Escape column | `/` Feature details after one accept | Tagged Feature reads `escape`; others `unresolved` until the 67 are decided; caption still explains the glossary | `s4-escape.png` |
| E2 | Metrics | `/` | `changes-with-observed-escapes` computed or withheld with a real reason, never silent 0/31 | `s4-metrics.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| CLI spawn/resume/accept exists | A1 |
| Labels follow accepted RCA-based tags | A2, E1 |
| No automatic acceptance | A2 |
| Escape rate not faked as 0/31 | A2, E2 |

### Stage 5 — Complete Metrics table (remaining withheld rows)

**Milestone:** Every `METRIC_IDS` row is present for the selected release. Coverage/CDA/exposure stay withheld/deferred. No new fake zeros.

**Branch:** `codex/cdt-release-cohort-s5`

**Files touched:** `compute.mjs` / `assemble.mjs`; `render-metrics.mjs`; `scripts/test/analytics/compute.test.mjs`.

**Work:** Emit withheld/deferred rows for schema IDs still unused. `proven-introduction-share` stays not-evaluable even after Stage 4 tags.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Full METRIC_IDS set | `npx vitest run skills/customer-defect-trends/scripts/test/analytics/compute.test.mjs skills/customer-defect-trends/scripts/test/analytics/schema.test.mjs` | set(metricId) === METRIC_IDS |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Metrics | `/` | Caption 25.12; full row set; unresolved/withheld readable | `s5-metrics.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Table complete for the release | A1, E1 |

---

## Work split

| You | I |
|---|---|
| Eyeball `:4320` after each stage | Implement on `codex/cdt-release-cohort-sN` |
| **Accept** introduction drafts (`accept-introduction`) — not automatic | Dispatch `tag-introductions` manifests; never stamp without you |
| Say if 50% majority should move after 25.12 harvest density | Playwright under `output/playwright/customer-defect-trends-release-cohort/` |

## Next command (after approval)

```bash
git checkout -b codex/cdt-release-cohort-s1
```
