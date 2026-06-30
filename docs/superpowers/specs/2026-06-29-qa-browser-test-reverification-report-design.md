# qa-browser-test re-verification report

**Date:** 2026-06-29
**Status:** Approved design (grilled), awaiting implementation plan
**Owner:** QA tooling
**Approach chosen:** New post-completion stage + `qa-repro-reporter` subagent, independent of the dormant product-defect store

## Purpose

After a `qa-browser-test` run, the only narrative artifact is `final_report.md`, which
aggregates failures by root-cause for a fast read. To actually **re-verify** a failed or
blocked scenario today, a human must cross-reference three files by hand:

| Needed for re-verification | Where it lives today |
|---|---|
| Reproduce steps | `test_progress.md` per-scenario block (numbered steps) |
| Expected result | `test_progress.md` (`**Expected:**` line) + fixtures in `**Uses:**` |
| Actual result | `scenarios/<id>/result.json` → `observations[]` and `errors[]` (each carries `component`, `code`, `detail`, `message`, `screenshot`) |
| Conclusion | Synthesized only in `final_report.md`, grouped by error code |
| Screenshots | `scenarios/<id>/attempts/<n>/screenshots/` (numbered, captioned filenames) |

Observed in the BCIN-8099 run (88 scenarios, 70 pass / 13 fail / 5 blocked): understanding
any single failure means opening `test_progress.md` for the steps, `result.json` for the
actual behaviour, and the `attempts/<n>/screenshots/` folder for evidence — the exact
manual walk this work eliminates.

**Goal:** produce one additional report, `reverification_report.md`, that joins these
sources into a self-contained, per-scenario **re-verification dossier** for every failed and
blocked scenario, so each issue can be re-checked without spelunking.

## Non-goals

- Does **not** replace or restructure `final_report.md` (the 5-minute aggregated read stays).
- Does **not** change the `qa-scenario-executor` contract or `result.json` schema.
- Does **not** revive or populate the dormant product-defect store (see Context below).
- Does **not** cover passing scenarios. Passes that flagged a finding needing manual
  confirmation (e.g. BCIN-8099 scenario-39/40) already carry `status: "fail"`, so they are
  included by the fail+blocked scope without special handling.
- Does **not** re-run any browser tests. The report is built purely from on-disk artifacts.

## Context: the dormant product-defect store (and why we stay independent)

The skill already contains a complete **but unproduced** product-defect subsystem:
`productDefect.mjs` (a record schema with `observed` / `expected` / `evidence` / `severity` /
`fingerprint`), `defectFingerprint.mjs` (`computeFingerprint`), `defectTriage.mjs`
(`dedupeDefectsByFingerprint`), and `githubIssuesStage.mjs` (reads `product_defects.jsonl` →
`product_defects_triage.json` → files issues). **Nothing calls `appendDefect`** — the file is
absent from the BCIN-8099 run, and `final_report.md` builds its failures from `result.json`
`errors[]`, not from defects.

This work deliberately **does not** light up that subsystem. Reviving it would require
synthesizing `observed`/`expected`/`fingerprint`/`severity`/`signal` records that
`result.json` does not carry, would change the executor or add a producer, and could not
backfill existing runs. The re-verification report is built independently from on-disk
artifacts so it stays backfillable and tightly scoped. The overlap (two representations of
"observed vs expected") is recorded as a documented trade-off (see ADR offer) and left as
future unification work.

## Approach

A deterministic builder joins the per-scenario sources into a tested
`reverification_data.json` **join sidecar**, then emits a spawn manifest that hands the
`qa-repro-reporter` agent the sidecar plus `final_report.md`; the agent writes the prose
report. The stage is a **post-completion stage** modeled on `suggestion_generation`
(Stage 8.5) — not workflowState-tracked, rebuilt unconditionally, terminating via the
orchestrator's output-file handshake.

Rejected alternatives (resolved during grill):
- **Extend `qa-run-summarizer`** — overloads an already-large agent; couples the 5-minute
  summary to the deep dossier; awkward to re-run standalone.
- **Executor writes `repro.md` at execution time** — changes the executor contract for every
  scenario and cannot backfill existing runs.
- **Builder-side clustering by `errors[].code`** — the `OTHER` code is a catch-all (it
  swallowed BCIN-8099 scenario-67/70/74), and re-deriving clusters risks disagreeing with
  `final_report.md`. Superseded by reusing the final report's groupings.
- **Inline join records into the prompt** — bloats the prompt, not reusable, join logic not
  unit-testable in isolation. Superseded by the sidecar.
- **WorkflowState-tracked stage with reset-to-pending** — heavier machinery whose reset
  fights backfill. Superseded by the untracked post-completion model.

## Output: `reverification_report.md`

Written to `output/qa-browser-test/<RUN_ID>/reverification_report.md`. Three parts.

### (a) Header

- Title `# QA Re-verification Report — <runId>`
- Environment URL + user (from `context/environment.json`, redacted)
- Counts: N failed, M blocked
- One-line legend for the step markers (✅ pass / ❌ fail / 🚫 blocked / ⚠️ mixed).

### (b) Defect-cluster index

Re-verify **once per cluster**; redundant scenarios are flagged so the same root cause is
not re-checked N times. **Clusters are reused from `final_report.md`** — the agent reads the
final report's `### Root cause:` groupings (written one stage earlier) and aligns the index
with them so the two reports tell the same story. Only when `final_report.md` is absent
(e.g. standalone backfill on a run that never produced one) does the agent fall back to
grouping by `errors[].code`. **Type** (Product defect / Product divergence / Environment or
fixture block) is agent-judged from `errors[].code` (`DEPENDENCY_BLOCKED` → block; others →
product) plus the final report's language.

```markdown
## Defect Clusters (re-verify once per cluster)

| Cluster | Root cause | Scenarios | Type | Priority |
|---|---|---|---|---|
| C1 | Data Explorer incremental-fetch drops loaded elements/selections | 67, 70, 74 | Product defect | P1 |
| C3 | Intelligent Cube browse/filter model diverges from normal report | 11 | Product divergence | P1 |
| C8 | Environment / engine / fixture blocks (reachable arm passed) | 79, 80, 84, 85, 87 | Environment block — not product | — |
```

### (c) Per-scenario dossier (hybrid format)

One self-contained dossier per scenario, in scenario order, cross-referencing its cluster.
Anatomy (real BCIN-8099 scenario-11 data):

```markdown
### scenario-11 — Cube browse/drill/filter parity with normal report
**Priority:** P1 · **Status:** ❌ FAIL (2/5) · **Cluster:** C3 · **Codes:** OPERATION_ABSENT, UI_CONTROL_ABSENT

**Setup / Preconditions**
- **Env:** https://[REDACTED_HOST]/MicroStrategyLibrary · **User:** mstr1
- **Object under test:** `RPT_IntelligentCube` → `cubeReport`, id `906D1E304A42A1F05BAE2A93BB4907DE` (Education/Schools dataset)
- **Knowledge needed:** cube editor object-panel & filter model on 26.07; Data Explorer scoping on a cube vs normal report

**Reproduce**
1. ✅ Sign in to Library as mstr1
2. ✅ Open `cubeReport` in tree presentation (toggle = `span[aria-label='Toggle Tree Mode']`)
3. ❌ Data Explorer → drill `HIER_MultiLevel` → attribute → elements
4. ⚠️ Click / double / right-click / multi-select element rows
5. ❌ Add one element to the Report Filter

**Expected:** all browse/drill/filter behaviors match the normal-report arm.

**Where it broke (Expected vs Actual)**

| Step | Expected | Actual | Code |
|---|---|---|---|
| 3 | Drills Customers → ~10k elements | Cube's flat attribute-forms; no `dataExplorer` fetch; switchers no-op | OPERATION_ABSENT |
| 5 | Predicate lands in Report Filter | Cube has no Report Filter (only Cube/View Filter); lands via View Filter | UI_CONTROL_ABSENT |

**Conclusion:** Product divergence — reproducible, not a synthetic-input artifact.
**Re-verify:** open `cubeReport`, confirm (1) Data Explorer is flat-only, (2) FILTER funnel has no Report Filter.

**Evidence (in order)**
![003 tree-mode browse](scenarios/scenario-11/attempts/1/screenshots/003-tree-mode-browse.png)
![005 cube-attr no element drill — KEY](scenarios/scenario-11/attempts/1/screenshots/005-cube-attr-no-element-drill.png)
![006 filter tab view filter only](scenarios/scenario-11/attempts/1/screenshots/006-filter-tab-view-filter-only.png)
![010 view filter element chip](scenarios/scenario-11/attempts/1/screenshots/010-view-filter-element-chip-committed.png)
```

Format rules:
- **Reproduce** is the narrative step list (text from `test_progress.md`); each step's marker
  is derived from `result.json` (see Join authority), **not** from the `[x]`/`[!]`/`[~]`
  checkboxes (which are demonstrably inconsistent with `result.json`).
- **Where it broke** covers only the failing/blocked steps — those with a `result.json`
  `errors[]` entry whose `component` maps to that step.
- **Evidence** embeds screenshots inline as markdown images with **relative paths** (so the
  markdown viewer renders them); the screenshot named in each `errors[].screenshot` is
  annotated **KEY**, and the gallery is the attempt directory those KEY shots live in.
- **Blocked** dossiers use the same shape; the Conclusion states it is an
  environment/engine/fixture block and names the reachable arm that passed.
- **Edge case** — a fail/blocked scenario with an empty `errors[]` degrades gracefully: the
  dossier is built from steps + `observations[]`, and "Where it broke" notes that no
  structured error was recorded.

## Components & data flow

```
task.json (status list) ─┐
test_progress.md ────────┤  reproReportBuilder.mjs        reverification_data.json    qa-repro-reporter
result.json (per scen) ──┼─►  (deterministic JOIN +  ──►  (tested sidecar)  ──┐        (agent: align clusters
objects_to_create.json ──┤    redactEvidenceObject)                          ├──────►  to final_report, write
environment.json ────────┤                              spawn manifest ──────┘         hybrid dossiers)
attempts/*/screenshots/ ─┘                              + final_report.md path                    │
                                                                                                  ▼
                                                                                    reverification_report.md
```

### `scripts/lib/reproReportBuilder.mjs` (new, deterministic)

Responsibilities (pure join functions at the core; file reads/writes at the edges):
1. Read `task.json`; select scenarios whose status is `fail` or `blocked`.
2. For each selected scenario, build a join record:
   - Step **text** + `Expected` + `Uses` from the `test_progress.md` block — reuse
     **`parseTestProgress.mjs`** (its `done` boolean is ignored; step text only).
   - `status`, `steps_total`, `steps_pass`, `knowledge_required`, `observations[]`,
     `errors[]` from `scenarios/<id>/result.json`.
   - **Per-step markers from `result.json`** (authoritative): a step is ❌ if an `errors[]`
     entry's `component` (`step-N`) maps to it with a non-block code, 🚫 if its code is
     `DEPENDENCY_BLOCKED`, else neutral/✅. The `[x]`/`[!]`/`[~]` checkboxes are ignored.
   - Resolved object name → id/location/type for each `Uses` entry from
     `objects_to_create.json`.
   - Environment URL + user from `context/environment.json`.
   - Evidence: KEY screenshots = the `errors[].screenshot` paths; gallery = the attempt
     directory those live in (fallback: latest `attempts/<n>/` if no error screenshot).
3. **Redact** every text field (`observations`, `errors[].detail/message`, env URL, knowledge)
   through **`redactEvidenceObject`** (from `defectFingerprint.mjs`) before persisting.
4. Write `reverification_data.json` (the sidecar) and emit a spawn manifest whose `task`
   references the sidecar path **and** `final_report.md`, with `output_file` set to the
   absolute `reverification_report.md` path. Modeled on `suggestionAgent.mjs`.

If there are **zero** fail/blocked scenarios, the builder writes a one-line
`reverification_report.md` ("No failed or blocked scenarios in this run.") and does **not**
spawn an agent (no manifest emitted).

### `qa-repro-reporter` agent (new)

- **Model:** Sonnet (prose synthesis from an already-structured sidecar; consistent with the
  `qa-run-summarizer` and reviewer agents staying Sonnet per project convention).
- **Tools:** Read, Bash, Write.
- **Input:** the sidecar (`reverification_data.json`) for the per-scenario join, and
  `final_report.md` for cluster alignment + conclusions language.
- **Output:** writes `reverification_report.md` (header + cluster index aligned to the final
  report + hybrid dossiers). Output only the file body, no inline commentary.
- Defined in `.github/agents/qa-repro-reporter.agent.md` and **mirrored** to
  `.claude/agents/qa-repro-reporter.agent.md` so both runtimes discover it.

## Integration points

- **`scripts/lib/reproReportBuilder.mjs`**: new module (join + sidecar + manifest), plus a
  thin `runReproReport({ runId, runDir })` exported for the stage handler.
- **`scripts/lib/runStage.mjs`**: add a `repro_report` entry to `STAGE_HANDLERS` whose handler
  (modeled on `runSuggestionGeneration`) calls the builder and `console.log`s
  `SPAWN_MANIFEST: <path>`. **Not** added to the workflowState `STAGES` array.
- **`scripts/run.sh`**:
  - Add `run_stage repro_report` immediately after `run_stage final_report` (it needs
    `final_report.md`), before `suggestion_generation`.
  - Add a standalone `--repro-report <ISSUE_KEY>` flag that resolves the existing run dir,
    deletes any stale `reverification_report.md` (so the handshake re-dispatches), and runs
    **only** the `repro_report` stage through the normal orchestrator loop — enabling backfill
    against completed runs (e.g. BCIN-8099) without re-executing tests.
- **`SKILL.md`**: add Stage 8.6 to the pipeline table, list `reverification_report.md` +
  `reverification_data.json` in the Output section, and document the `--repro-report` flag.
- **`templates/reverification_report.md`**: a format spec template (header + cluster index +
  dossier anatomy), parallel to `templates/test_progress.md`.

## Reuse (no duplication)

| Need | Existing module |
|---|---|
| Parse per-scenario step text + expected | `scripts/lib/parseTestProgress.mjs` |
| Manifest + post-completion stage pattern | `scripts/lib/suggestionAgent.mjs` |
| Secret redaction | `redactEvidenceObject` in `scripts/lib/defectFingerprint.mjs` |
| Canonical error codes (block vs product) | `scripts/lib/errorCodes.mjs` |
| Resolved object ids/locations | `objects_to_create.json` (already in run dir) |
| Cluster groupings + conclusion language | `final_report.md` (read by the agent) |

## Testing (TDD)

- **Unit** — `scripts/test/reproReportBuilder.test.mjs` against temp-dir fixtures
  (`mkdtempSync`), asserting on the `reverification_data.json` sidecar:
  - fail+blocked filtering (passes excluded);
  - the step-text join (from `test_progress.md`) + the `errors[].component` → step-marker
    mapping (❌ vs 🚫 vs neutral), including the scenario-11 case where checkboxes disagree
    with `errors[]`;
  - screenshot selection (KEY = `errors[].screenshot`; gallery = that attempt's dir; latest
    fallback);
  - redaction (an `authToken=...` in an observation is scrubbed in the sidecar);
  - the empty-`errors[]` graceful-degrade record;
  - the zero-failure short-circuit (one-line report, no manifest);
  - manifest shape (`task` references sidecar + `final_report.md`; `output_file` set).
- **Subprocess smoke** — `spawnSync(process.execPath, ['scripts/lib/runStage.mjs',
  'repro_report', runDir], { cwd: SKILL_ROOT })` against a minimal run-dir fixture; assert
  `SPAWN_MANIFEST:` is emitted with a manifest pointing at the `reverification_report.md`
  `output_file`, and that the zero-failure fixture completes without a manifest.
- The agent's prose is not unit-tested; coverage targets the builder feeding it a complete,
  correct, redacted sidecar.

## Glossary terms introduced

Added to `CONTEXT.md`: **Re-verification report**, **Re-verification dossier**,
**Defect cluster**, **Join sidecar**.

## Open choices (locked)

- **Filename:** `reverification_report.md`; sidecar `reverification_data.json`.
- **Scope:** fail + blocked only.
- **Evidence rendering:** inline markdown images with relative paths.
- **Agent model:** Sonnet.
