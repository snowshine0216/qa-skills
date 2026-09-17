# Handoff — qa-browser-test reverification report: exact test objects per dossier, unredacted env

- Handoff path: `docs/handoffs/2026-09-16-qbt-reverification-report-objects.md`
- Machine transition state: `active`
- Human handoff Status: `open`
- Updated: `2026-09-16T02:37:00Z`

## Goal

Make Stage 8.6's `reverification_report.md` self-sufficient and human-readable: every fail/blocked dossier lists its own test objects (title, oid, folder, open URL, role, Save As copy / Overwrite target with provenance); header and every `Env:` line show the live Library URL, user, and password verbatim with no `[REDACTED_HOST]`; the run-level objects table is generated from structured data instead of hand-typed from `.staging/fixture-oids.json`. All other persisted artifacts keep today's redaction.

Authoritative plan: `docs/plans/2026-09-16-qbt-reverification-report-objects.md` with index `docs/plans/2026-09-16-qbt-reverification-report-objects.work-items.json`.

Reference candidate report: `/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCIN-9446/runs/20260914T121556Z-409eed87/reverification_report.md` (pre-plan copy beside it as `reverification_report.md.pre-plan`).

## Stage status

- Plan/revision: `docs/plans/2026-09-16-qbt-reverification-report-objects.md@b678e683cbdbeef4af625d26ca5ef422a1ca1b67012c1fb2d8fe3d4c5ed4cc77`
- Approved packet: `docs/plans/2026-09-16-qbt-reverification-report-objects.work-items.json@9b9d665f65caef3b55a8c20270c6d62f3b161af70eb20b58a4becb2ddb03bdf6`
- Active or just closed: **Stage S5 — Live verification on the candidate run (just closed)**
- Work-item IDs: `S1.1, S1.2, S2.1, S2.2, S3.1, S3.2, S4.1, S5.1`
- Requirement IDs: `R1, R2, R3, R4, R5`
- Root session ID: Cursor continue session `1312d354-f5ad-4098-bd1a-bd4716185f33` (originating request `ffbbc286-fa1b-4c79-9b33-2033be02618f`)
- Session identity assurance: `host-provided`
- Transition receipt path: `none`
- Integration branch: `cursor/dfa1d01e` (worktree branch; base `65c2ac8c5`, which already includes `f377612f8` instance_state digest)
- Kept worktree: `/Users/xuyin/.cursor/worktrees/qa-skills/6za2`
- Next stage: `not-applicable`
- Next milestone (verbatim): "S5 runs once after S4.1."
- Protected foreign work: the worktree carries **unrelated** uncommitted changes that this workstream must not stage, revert, or commit — modified: `docs/handoffs/evidence/qpo-clarification/**`, `environments/tec-l-1183620/inventory/{metadata,report}.json`, `skills/qa-browser-test/scripts/lib/object-provisioning/inventoryReuseDecision.mjs`, `skills/qa-browser-test/scripts/test/object-provisioning/inventoryReuseDispatch.test.mjs`, `skills/strategy-test/**/*.md`; untracked: `.scratch/qbt-bcin9446-improvement-fixes/`, `docs/handoffs/2026-09-14-bcin-9446-save-commit-coverage.md`, `docs/handoffs/2026-09-15-qbt-bcin9446-improvement-fixes.md`, `docs/handoffs/evidence/qpo-clarification/s4/unresolved/clarification/rounds/854e636f…/`. Disposition: leave untouched; only this handoff, the two `docs/plans/2026-09-16-qbt-reverification-report-objects.*` files, and the QBT reporting/agent files listed under Remaining belong to this workstream.

## Branch + PR

- Branch: `cursor/dfa1d01e`
- PR/ref: `none`

## Evidence receipts

| Evidence | Artifact path | SHA-256 | Producing command/review | Result | Acceptance ref |
|---|---|---|---|---|---|
| E1 plan | `docs/plans/2026-09-16-qbt-reverification-report-objects.md` | `b678e683cbdbeef4af625d26ca5ef422a1ca1b67012c1fb2d8fe3d4c5ed4cc77` | continue-session amendment: v2 overlay, unique fixture_groups fallback, resolveUses pass-through (CI-1..CI-3, CS-1) | written | operator continue |
| E2 index | `docs/plans/2026-09-16-qbt-reverification-report-objects.work-items.json` | `9b9d665f65caef3b55a8c20270c6d62f3b161af70eb20b58a4becb2ddb03bdf6` | structurally ready at implementation start | written | operator continue |
| E3 candidate report (pre-plan) | `/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCIN-9446/runs/20260914T121556Z-409eed87/reverification_report.md.pre-plan` | `015b8c2629e65454044e8e3cba52e92d0f2e4d185d6fae570ecf736363915fbd` | `cp -n` of the Stage 8.6 report before S5 rebuild | baseline | n/a |
| E4 reviews | plan Status «Review dispositions» | n/a | cold-implementer + cross-stage on current owner functions and candidate run artifacts | CI-1..CI-3 resolved; CS-1 resolved; CS-2 non-material | parent |
| E5 regenerated sidecar | `/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCIN-9446/runs/20260914T121556Z-409eed87/reverification_data.json` | `032fb779a9bfcfc37de77c98e616111f3591a515b616c15c264f407f85cc48b5` | `runReproReport({ runId: 'BCIN-9446', runDir: <candidate> })` after S1–S3 + sibling-admission fix | 25 scenarios; 25/25 uses with 32-hex oid + open_url; password present (len 6); scenarios 10–27 derived 16/16 inferred | S5.1 |
| E6 regenerated report | `/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCIN-9446/runs/20260914T121556Z-409eed87/reverification_report.md` | `d16dcab8827a12b1f3eda192a574d25715f94ad9f381974c9bbd4f27c974998f` | qa-repro-reporter against E5 + `final_report.md` | 25 dossiers; 25 Objects tables; header+Env live host + Password + Project; no `[REDACTED` in the markdown | S5.1 |

## Merge receipt

| Source branch | Target branch | PR/ref | Merge SHA | Verified by |
|---|---|---|---|---|
| `not-yet-merged` | `main` | `none` | `none` | `pending` |

## Environment & ports

- Library under test: `https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary`, user `mstr1`, project `B7CA92F04B9FAE8D941C3E9B7E0CD754` (MicroStrategy Tutorial). Password env name: `QA_LIBRARY_DEFAULT_PASS` (resolved via `lib/env.mjs` `mergeConfig(process.env, loadDotenv())`; `.env` lives at the primary checkout `/Users/xuyin/Documents/Repository/qa-skills/.env`).
- Node via nvm (22.13–22.x or 25+); tests: `npx vitest run <file>`; ratchet: `npm run ratchet:qbt`.
- Stage 8.6 sidecar rebuild for **this** candidate must call `runReproReport` with the exact run dir. Do **not** use `bash skills/qa-browser-test/scripts/run.sh --repro-report BCIN-9446`: `latest_run_dir` currently resolves to `.../BCIN-9446/runs/strategy-test`.

## Done (with evidence)

- [x] Root causes verified on the candidate run, not inferred — E1.
- [x] Ratchet constraint recorded — E1; `reproReportBuilder.mjs` 327/337, `runReproReport` 65/66 after implementation.
- [x] Plan + `implementation-plan/v1` index written — E1, E2.
- [x] This handoff written at the explicit path above.
- [x] Operator authorized implementation by asking to continue this handoff.
- [x] Cold-implementer + cross-stage reviews recorded — E4.
- [x] **S1.1** `unitFixtureResolver.mjs` + v2 `withManifestUses` overlay — `unitFixtureResolver.test.mjs`.
- [x] **S1.2** `objectRecordEnrichment.mjs` + `resolveUses` pass-through — `objectRecordEnrichment.test.mjs`.
- [x] **S2.1** `reproEnvSummary.mjs` (password via `lib/env.mjs`) + **S2.2** drop whole-sidecar `redactEvidenceObject` — inverted `buildSidecar` test; `lib/redaction.mjs` unchanged (R4).
- [x] **S3.1** `instance_state.savedName` / `saveKind` in executor contract prose — `executorResultContract.test.mjs`.
- [x] **S3.2** `derivedObjects.mjs` recorded / operator / inferred + consumption inheritance — `derivedObjects.test.mjs`.
- [x] **S4.1** template + `.claude/agents/qa-repro-reporter.agent.md` + generated `.codex` toml + `.github` byte copy + `SKILL.md` password-on-disk sentence — `reproReportTemplate.test.mjs`; `node scripts/generate-codex-agents.mjs --check` clean.
- [x] **S5.1** hermetic integration test `runReproReport writes an unredacted sidecar whose scenarios carry resolved uses and derived_objects` — `reproReportBuilder.test.mjs` (55 then 58 after sibling test).
- [x] Known-cause join: `admitReproScenarioResults` also loads passing `--authoring` siblings so consumption dossiers inherit Save As / Overwrite targets — `reproResultAdmission.test.mjs`; live scenario-19/20 consumption now inferred overwrite oids.
- [x] Live sidecar + report regenerated on `20260914T121556Z-409eed87` — E5, E6. Fail-row oids from the pre-plan 47-row table all reappear in the sidecar; generated run-level table is fail/blocked only (41 rows vs 47 because passing pairs are out of Stage 8.6 scope).
- [x] Silent-failure inventory: `objectRecordEnrichment.mjs:RETURN_NULL` recorded in `silentFailureInventory.test.mjs` (S1.2 missing `result_path` → `manifest_only`).
- [x] `npm run ratchet:qbt` OK. Focused vitest files for this workstream green (including `silentFailureInventory.test.mjs`). Full `npm test` / `test:vitest` was started, hit the inventory fail before the ACCEPTED entry, and was not re-run to completion.

## Remaining (ordered)

1. [ ] Commit **only** this workstream’s files when the operator asks. Explicit paths:
   - `docs/handoffs/2026-09-16-qbt-reverification-report-objects.md`
   - `docs/plans/2026-09-16-qbt-reverification-report-objects.md`
   - `docs/plans/2026-09-16-qbt-reverification-report-objects.work-items.json`
   - `.claude/agents/qa-repro-reporter.agent.md`
   - `.codex/agents/qa-repro-reporter.toml`
   - `.github/agents/qa-repro-reporter.agent.md`
   - `skills/qa-browser-test/SKILL.md`
   - `skills/qa-browser-test/templates/reverification_report.md`
   - `skills/qa-browser-test/scripts/lib/run-reporting/{reproReportBuilder,reproResultAdmission,derivedObjects,objectRecordEnrichment,reproEnvSummary,unitFixtureResolver}.mjs`
   - `skills/qa-browser-test/scripts/lib/scenario-execution/scenarioOutputContract.mjs`
   - `skills/qa-browser-test/scripts/test/run-reporting/{reproReportBuilder,reproResultAdmission,derivedObjects,objectRecordEnrichment,reproEnvSummary,reproReportTemplate,unitFixtureResolver}.test.mjs`
   - `skills/qa-browser-test/scripts/test/scenario-execution/executorResultContract.test.mjs`
   - `skills/qa-browser-test/scripts/test/trace/silentFailureInventory.test.mjs`
   - `test-support/qbt-ratchet/baseline.json`
   - `test-support/tests/qpoRatchetScopeThreading.test.mjs`
2. [ ] Optional: re-run `npm test` after the silent-failure inventory entry (full suite was not completed in this session).

## Deviations

- The plan changed from the first verbal sketch in two places, both recorded in E1: derived-object identity extends the existing `instance_state` contract (not a new `produced_objects[]`), and all logic is placed in new modules because of the ratchet ceiling.
- No `.scratch/<feature>/` issue files were created; `docs/plans/` matches the repo's existing plan convention.
- Continue-session reviews amended S1.1 (v2 overlay + unique fixture_groups fallback) and S1.2 (`resolveUses` pass-through). The original diagnosis that the candidate is a v3 run was wrong: `coverage_contract_version` is 2.
- S5 live gate did **not** use `run.sh --repro-report BCIN-9446` (would have hit `runs/strategy-test`). Sidecar rebuilt via `runReproReport` on the exact candidate path; report written by qa-repro-reporter from that sidecar.
- Passing authoring sibling load was not in the original S3.2 I/O seam; S5 showed scenario-19/20 consumption `derived_objects` empty until `authoringSiblingIds` was added to `admitReproScenarioResults`.
- Regenerated sidecar `JSON.stringify` still contains one `[REDACTED_HOST]` inside `scenario-05--Library-Report--consumption` `checks[].evidence.observed.href` (copied from settled check evidence). Header/Env URL is the live lab host. The markdown report has **no** `[REDACTED` substring.
- Extra sidecar oid vs the pre-plan fail rows: Tutorial clone source `3F1269F1174613C42C4853BE491D0F98` rendered as `Do not touch`.
- S3.1 rendered-executor-prompt evidence file was not published under `output/qa-browser-test/plan-evidence/`.

## Awaiting human confirmation

- After S2, `reverification_data.json` and `reverification_report.md` contain the live lab password in plain text under gitignored `output/`. Do not paste them into Jira/GitHub/Teams as-is. `lib/redaction.mjs` and all other artifacts are unchanged (R4). Implementation of S2–S5 has landed; the consequence is now on disk.

## Transition repair

- none

## Gotchas & landmines

- `run.sh --repro-report` never sources the env exports; only `lib/env.mjs` `loadDotenv()` gets the password on that path.
- `latest_run_dir` for BCIN-9446 currently prints `.../runs/strategy-test`, not `20260914T121556Z-409eed87`. Rebuild this candidate with an explicit `runDir`.
- `reproReportBuilder.mjs` cannot gain a net line without failing `npm run ratchet:qbt`; `runReproReport` cannot exceed 66 lines.
- Candidate run is v2: sharded `test_progress/`, `execution_units[].id`, `**Fixture:**` present, `**Uses:**` absent.
- Candidate `fixture_groups[]` repeats `(Library-Report, consumption)` per fixture. Fallback requires a unique fixture name.
- Three agent-file copies: `.claude/agents/*.agent.md` is the source; `.codex/agents/*.toml` is generated; `.github/agents/*.agent.md` is a byte copy.
- The worktree carries unrelated modified/untracked files (see Protected foreign work). Stage by explicit path only.
- Do not edit `.claude/skills/**` or `.agents/skills/**` copies of qa-browser-test.

## Next command to run

```bash
cd /Users/xuyin/.cursor/worktrees/qa-skills/6za2 && git add \
  docs/handoffs/2026-09-16-qbt-reverification-report-objects.md \
  docs/plans/2026-09-16-qbt-reverification-report-objects.md \
  docs/plans/2026-09-16-qbt-reverification-report-objects.work-items.json \
  .claude/agents/qa-repro-reporter.agent.md \
  .codex/agents/qa-repro-reporter.toml \
  .github/agents/qa-repro-reporter.agent.md \
  skills/qa-browser-test/SKILL.md \
  skills/qa-browser-test/templates/reverification_report.md \
  skills/qa-browser-test/scripts/lib/run-reporting/reproReportBuilder.mjs \
  skills/qa-browser-test/scripts/lib/run-reporting/reproResultAdmission.mjs \
  skills/qa-browser-test/scripts/lib/run-reporting/derivedObjects.mjs \
  skills/qa-browser-test/scripts/lib/run-reporting/objectRecordEnrichment.mjs \
  skills/qa-browser-test/scripts/lib/run-reporting/reproEnvSummary.mjs \
  skills/qa-browser-test/scripts/lib/run-reporting/unitFixtureResolver.mjs \
  skills/qa-browser-test/scripts/lib/scenario-execution/scenarioOutputContract.mjs \
  skills/qa-browser-test/scripts/test/run-reporting/reproReportBuilder.test.mjs \
  skills/qa-browser-test/scripts/test/run-reporting/reproResultAdmission.test.mjs \
  skills/qa-browser-test/scripts/test/run-reporting/derivedObjects.test.mjs \
  skills/qa-browser-test/scripts/test/run-reporting/objectRecordEnrichment.test.mjs \
  skills/qa-browser-test/scripts/test/run-reporting/reproEnvSummary.test.mjs \
  skills/qa-browser-test/scripts/test/run-reporting/reproReportTemplate.test.mjs \
  skills/qa-browser-test/scripts/test/run-reporting/unitFixtureResolver.test.mjs \
  skills/qa-browser-test/scripts/test/scenario-execution/executorResultContract.test.mjs \
  skills/qa-browser-test/scripts/test/trace/silentFailureInventory.test.mjs \
  test-support/qbt-ratchet/baseline.json \
  test-support/tests/qpoRatchetScopeThreading.test.mjs
```
