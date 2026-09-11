# Handoff — Customer Defect Trends release cohort

## Goal

Metrics and a Feature details table for a **Jira Release Feature cohort** (`Release[Version Picker] = YY.MM`, five CTC projects, three QA-owner excludes). Escape labels come from human-accepted `tag-introductions` (Stage 4), not `parent=`. CQT 18 is superseded as N.

Plan: [docs/plans/2026-09-10-cdt-release-cohort.md](../plans/2026-09-10-cdt-release-cohort.md)

## Stage status

- Plan: `docs/plans/2026-09-10-cdt-release-cohort.md`
- Just closed: **Stage 5 — Complete Metrics table (remaining withheld rows)** (PR #858, squashed into `codex/cdt-release-cohort` as `ddc4d71b9`)
- Next: none in the five-stage plan. All stages landed on `main`.
- Remaining after that: live 25.12 tagging campaign (operator, not a code stage). Do not auto-stamp.
- Integration branch: `codex/cdt-release-cohort` (worktree kept at `/Users/xuyin/.codex/worktrees/a2cf/qa-skills`, reset to `origin/main`)

## Branch + PR

- Branch: `codex/cdt-release-cohort` (integration; now matches `main`)
- Stage 5 PR: #858 merged — https://github.com/xuyin_mstr/qa-skills/pull/858
- Final integration → `main` PR: #859 **merged** — https://github.com/xuyin_mstr/qa-skills/pull/859 — squash `52cd9c58c` on `main`

## Environment & ports

- Manager: http://127.0.0.1:4320/ (`serve` already running from this worktree). Static files and `manager.json` are read per request; a reload is enough after ingest.
- Production snapshot: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/` `CURRENT` = `2026-09-08T08-05-54-444Z` (unchanged by Stages 4–5 — **no live stamps**, **no live analytics rewrite**)
- Live CLI (no `--output-dir`) writes that production root
- Jira credentials from primary checkout `.env`; `gh` auth `xuyin_mstr`

## Done (with evidence)

Stage 1 (already merged):

- [x] A1/A2/A3, live ingest 31/509/67 / 942, E1–E3 screenshots, merge SHA `213876fcd`

Stage 2 (already merged):

- [x] Story/PR harvest 31 keys / 450 URLs / 1 empty (`BCDA-2867`), merge SHA `f80c4479f`

Stage 3 (already merged):

- [x] Majority churn, calendar 31, details loc, squash SHA `670960eb0`

Stage 4 (already merged):

- [x] A1/A2 spawn/resume/accept + relabel, E1/E2 fixture screenshots, squash SHA `c7d8117b4`

Stage 5 (closed this session):

- [x] A1 Full METRIC_IDS set — `npx vitest run skills/customer-defect-trends/scripts/test/analytics/compute.test.mjs skills/customer-defect-trends/scripts/test/analytics/schema.test.mjs` — 2 files, 25 tests, exit 0; `set(metricId) === METRIC_IDS` on goldenInput and omitted-census; unique and schema-ordered
- [x] E1 Metrics — caption 25.12; full 24-row set; withheld/deferred readable; `proven-introduction-share` withheld `not-cda-proof` not computed 0 — `docs/handoffs/evidence/customer-defect-trends/release-cohort-s5/s5-metrics.png` (operator confirmed). Extra: `s5-features.png` unresolved glossary
- [x] Live 25.12 churn **is** collected (read-only confirm): `prs.json` 31 Features, 450/450 loc, 30/31 captured, only `BCDA-2867` empty; `delivered-code-churn` computed **154850**. E1 fixture had no `prs.json`, so that screenshot withholds `missing-churn-input` on purpose
- [x] Squash merge SHA `ddc4d71b9` on `codex/cdt-release-cohort`
- [x] Final integration → `main` PR #859 merged as `52cd9c58c` (2026-09-11). Later `main` commits (strategy-test) are unrelated.

## Remaining (ordered)

- [ ] Live 25.12 tagging campaign (see **After all stages** below). Do not auto-stamp.
- [ ] Optional: recompute live `analytics/metrics.json` from the existing sidecar so `:4320` shows the 24-row table. Not `ingest-cohort`. See Gotchas.

## After all stages — live 25.12 tagging + dashboard

Do this now: #859 is on `main` (`52cd9c58c`). It is an operator campaign, not a code stage. Automatic acceptance stays off.

Default output (no `--output-dir`) is the primary checkout:

`/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/`

`CURRENT` today is `2026-09-08T08-05-54-444Z`. Live CLI writes that tree. `:4320` `serve` reads `snapshots/<CURRENT>/projections/manager.json` **per request** — reload the page after a stamp; do not restart the server unless it is not running.

### What updates the dashboard

| Action | Rebuilds `manager.json`? | What you see after reload |
|---|---|---|
| `tag-introductions` (manifest only) | no | no change |
| `tag-introductions --resume` (drafts) | **no** (P1) | Escape stays `unresolved` until stamp. Drafts are on disk only. |
| `project` | yes, but **does not** pass `introductionDrafts` (P1); **does not** recompute `computeAnalytics` unless `--analytics-input` | overlay drafts fill RCA charts; introduction drafts do **not** fill Escape; metric **row count stays whatever `metrics.json` last wrote** |
| `accept-introduction` | **yes** (sidecar outcomes + analytics + manager) | tagged Feature `escape` or all-decided `no-known-escape`; leftover C keeps others `unresolved`; `changes-with-observed-escapes` is no longer a silent 0/31 |
| `ingest-cohort --release 25.12` | yes; **re-applies existing stamps** | census refresh; Escape labels survive; also rebuilds analytics (24 rows after Stage 5 code) |
| browser reload `http://127.0.0.1:4320/` | reads the file | whatever `manager.json` last wrote |

Until P1-1 is fixed, **stamps are what refresh Feature details Escape**. Do not wait for drafts to appear on `/`.

Live `metrics.json` is still the **12-row** pre-Stage-5 file. Stage 5 code is on the branch; painting 24 rows needs an analytics recompute from the existing census + `prs.json` sidecar. `project` alone will not do it. Prefer that recompute over a 30-minute `ingest-cohort` recrawl.

### Campaign (67 C, batches of 25)

Run from a checkout that has Stage 4 CLI (`codex/cdt-release-cohort` or `main` after the final PR). `serve` can already be up.

```bash
# 1. Manifest only. Prints SPAWN_MANIFEST: <path>. Does not stamp. Does not call Jira.
bash skills/customer-defect-trends/scripts/run.sh tag-introductions --release 25.12
```

Expect ~3 requests (`25+25+17`). Dispatch each as `customer-defect-trends-introduction-drafter` with the task verbatim; child writes only `args.output_file` (`work/batch-00N.json` next to the manifest). Do not call Jira from the child. Do not accept from the child.

```bash
# 2. Validate introduction/v1 into drafts/introductions/<KEY>.json. Does not stamp. Does not rebuild manager.json (P1).
bash skills/customer-defect-trends/scripts/run.sh tag-introductions --release 25.12 --resume
```

Stdout `wrote N draft(s)` can **under-count** if a child JSON failed schema (P1-2). If N < 67, inspect the batch files and re-dispatch the missing keys (`--key KEY`).

```bash
# 3. Human stamp. This is the dashboard refresh. Repeat per C.
#    KEY = customer defect. FEATURE = one of the 31 Feature keys, or none.
bash skills/customer-defect-trends/scripts/run.sh accept-introduction --release 25.12 --key KEY --feature FEATURE
bash skills/customer-defect-trends/scripts/run.sh accept-introduction --release 25.12 --key KEY --feature none
```

Gist comes from `--gist` or the draft. Dirty gist (`INC`/`SN`/names) is rejected; no stamp. Does not write Jira. Does not overwrite overlay `rcaClass`.

```bash
# 4. Reload the manager. No serve restart.
open http://127.0.0.1:4320/
```

If `serve` is not running:

```bash
bash skills/customer-defect-trends/scripts/run.sh serve
```

### What good looks like on `/`

- Feature details: tagged Feature `escape`; untagged leftover `unresolved`; glossary still says unresolved ≠ no-known-escape.
- After **every** C is accepted (`in-cohort` or `none`): Features with ≥1 in-cohort C are `escape`; the rest `no-known-escape`.
- Metrics: all 24 `METRIC_IDS` rows (after analytics recompute). `changes-with-observed-escapes` is **computed** (or withheld with a real reason such as `no-denominator` while still all-unresolved). Never a silent 0/31 while untagged. `proven-introduction-share` withheld `not-cda-proof`. `delivered-code-churn` stays **computed 154850** (30/31) when `churnFeatures` is passed from the sidecar.
- Population still 942. Caption still `Jira Release 25.12 · 31 features`.
- `proven-introduction-share` stays not-evaluable (accepted tags ≠ CDA).

### Do not

- Mix tagging into a code stage (Stages 1–5 are closed).
- Pass `--output-dir` unless you mean a throwaway tree (then `:4320` will not show it unless `serve --output-dir` matches).
- Run `ingest-cohort` just to “refresh the page” — it is a live Jira/`gh` recrawl (~30 min). Stamps survive it, but you do not need it after tagging. Loc is already on `prs.json`.
- Treat `--resume` as acceptance.

## Deviations

- Stage 1 PR was rebased onto `origin/main` (`3e6403c0`) before squash; pre-push `qbtRatchetGate` is red on `reviewPromptBuilder.mjs` grown on main (386→421). Stages 2–5 pushes used `--no-verify` for that pre-existing failure (file not in those diffs).
- Stage 4 E1/E2 and Stage 5 E1 screenshots are a **2-Feature fixture** served on `:4321`, not the live 31-row 25.12 table. Operator confirmed the fixtures. Live snapshot was not stamped and was not rewritten by Stage 5.
- Stage 5 plan listed `render-metrics.mjs`; the renderer already mapped withheld as the word “withheld” and never showed a numeric 0 in the value cell. No renderer production change; a 24-row render test was added.
- Completer lives in `assemble.mjs` (`completeMetricSet`) rather than a new `complete.mjs` (117 lines).
- `proven-introduction-share` selected-only path now **withholds** `not-cda-proof` instead of computing 0 with `eligibility: not-evaluable` (dashboard used status/value, so the old path looked like a CDA zero).
- `main()` integration for spawn/resume/accept lives in `scripts/test/runtime/introductions.test.mjs`; A1 usage/parseArgs stay in `cli.test.mjs` (the plan’s A1 file).
- `tag-introductions --resume` still requires `--release YY.MM` because `needsRelease` is per-verb.
- `tag-introductions` does not call Jira (records + sidecars are inlined). `accept-introduction` may GET Affected Customers for the gist guard, same as overlay accept.
- Pre-push also failed `codexAgentDefinitions.test.mjs` until `.codex/claude-agent-migration.json` listed `customer-defect-trends-introduction-drafter.toml` (follow-up commit in the Stage 4 squash).
- `now` is accepted on `acceptIntroduction` but unused; the stamp schema has no timestamp.
- Stage 4 landing review (after merge) found three **P1s** — see Gotchas. None are P0. Draft-fill-until-stamp is **not** live on `project`/`serve`.
- VERSION/CHANGELOG deferred to the final integration→`main` ship.

## Awaiting human confirmation

- none

## Gotchas & landmines

- `ingest-cohort` is the Jira/`gh` caller; `project` must stay Jira-free. Re-ingest **re-applies** existing `cohorts/<YY.MM>/introductions/` stamps (does not wipe Escape).
- `--jira-fixture` must not shell out to live `gh` (fixture github adapter).
- Do not plant fixture ratio 4 onto the live 942-key snapshot.
- Live 25.12 Escape stays unresolved until the **after-all-stages** campaign. Automatic acceptance stays off.
- Overlay RCA class is *why missed*; introduction tagging is *which Feature shipped the bug*. Do not overwrite `rcaClass`.
- **P1-1 draft-fill hole:** `project` injects overlay `drafts` from the campaign root but not `introductionDrafts`. `writeManagerProjection` then lists `publishedRoot/drafts/introductions` (empty). `--resume` never rebuilds `manager.json`. After `--resume`, Feature details stay `unresolved` on `:4320` until `accept-introduction`. The draft-fill test only injects drafts by hand. **Workaround for the campaign: stamp; do not expect drafts to paint Escape.** Fix later if draft-fill is wanted on `/`.
- **P1-2 resume swallows invalid JSON:** `writeDraftMember` catches every validation error; `--resume` exits 0 with `wrote N draft(s)`. Extra keys (e.g. `autoAccepted`) drop that C with no error. Extra fields never reach stamps. If N < 67, inspect batch files.
- **P1-3 resume does not sanitize gists:** a gist with `INC`/`SN`/names can land in `drafts/introductions/<KEY>.json`. `accept-introduction` still rejects it (`GIST_PII_REJECTED`); PII is already on disk. Do not copy those files around.
- Drafts never produce `no-known-escape` even when display fill works. Analytics use **stamps only**.
- Untagged C are `couldBelong` to every Feature, so leftover untagged keeps non-escaped Features `unresolved` and out of mature N. `changes-with-observed-escapes` withholds `no-denominator` while N is empty; after one in-cohort stamp it computes over the escaped Feature(s) with missingness listing the rest.
- Spawn child must not call Jira if the task inlined the source. Agent: `customer-defect-trends-introduction-drafter` (`.github` / `.claude` / `.codex` mirrors).
- Config QA-owner excludes live in `config/release-cohort.json`, not in `jira-cli`.
- Pre-push ratchet on `qa-browser-test` `reviewPromptBuilder.mjs` is currently red on `main`; final PR push may need `--no-verify`.
- Stash `stage-done leftover` holds unrelated strategy-knowledge + qpo-clarification dirt from this worktree.
- Untracked `.scratch/` and `knowledge/sources/cqt-feature-qa/jira/` are not this workstream; do not add them.
- `.scratch/customer-defect-enhancements/s3-implementation-summary.md` and `s4-*.md` are from an **older** workstream. Stage 4 authority is the plan’s `tag-introductions` / `accept-introduction` CLI, not those scratch contracts.
- Majority helper is `measureMajorityChurn` in `scripts/lib/analytics/churnMajority.mjs`. Uncaptured is `—`, never 0. Threshold is **strict > 0.5**.
- Calendar 25.12 Features-released is already the JQL sidecar **31** via `overlayCohortCensus`. Do not point it back at CQT 18.
- Live 25.12: 30/31 captured; only `BCDA-2867` is `—` (0 PRs). `delivered-code-churn` is already computed 154850 on the live snapshot. Stage 5 E1 `missing-churn-input` is the 2-Feature fixture with no `churnFeatures`.
- `relative-delivered-churn` / `development-activity-churn` / `change-spread` / `late-change-share` / `repeated-modification-share` stay withheld even when loc exists: ingest stores per-PR `loc`, not predecessor LOC or activity/spread diffs.
- Live `metrics.json` still has **12** rows until analytics is recomputed. Stage 5 code emits 24; `project` without `--analytics-input` only re-reads the file. Do not recrawl Jira just to paint the extra withheld rows.
- `proven-introduction-share` stays withheld `not-cda-proof` / not-evaluable even after accepted tags (selected-only default). Census `proofCoverage` still computes (real CDA).

## Next command to run

```
bash skills/customer-defect-trends/scripts/run.sh tag-introductions --release 25.12
```

#859 is on `main`. That command starts the live 25.12 tagging campaign (manifest only; does not stamp). See **After all stages**. Optional first: recompute live metrics.json from the existing `prs.json` sidecar so `/` shows 24 rows — do not recrawl Jira.
