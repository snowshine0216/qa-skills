# MASTER-SPEC — qa-browser-test re-verification report

**Mode:** spec (single feature; N=1)
**Run dir:** `docs/2026-06-29-qa-reverification-report/`
**Source spec:** `docs/superpowers/specs/2026-06-29-qa-browser-test-reverification-report-design.md` (approved, grilled)
**Feature branch:** `feature/qa-browser-reverification-report`
**Date:** 2026-06-29

## Scope classification

| # | Item | Scope | Rationale |
|---|------|-------|-----------|
| 001 | `qa-browser-test` re-verification report — deterministic `reproReportBuilder.mjs` join sidecar + `qa-repro-reporter` agent + `repro_report` post-completion stage + `--repro-report` backfill flag + SKILL.md/template docs | **IN** | Single, fully-specified, grilled feature. Builds `reverification_report.md` from on-disk artifacts; no executor/schema changes; backfillable. |

No OUT-scope items (single-feature spec). SKIPPED.md is empty.

## Goal (from source spec)

Produce one additional report, `reverification_report.md`, that joins per-scenario
sources (`test_progress.md` steps, `result.json` actual/errors/screenshots,
`objects_to_create.json` object ids, `environment.json` env) into a self-contained
per-scenario **re-verification dossier** for every failed and blocked scenario, so each
issue can be re-checked without manual cross-referencing of three files.

## Acceptance criteria (from source spec)

1. New deterministic `scripts/lib/reproReportBuilder.mjs` joins the sources into a tested
   `reverification_data.json` sidecar (fail+blocked filter; step-text join from
   `parseTestProgress.mjs`; per-step markers derived from `result.json` `errors[].component`,
   NOT the `[x]`/`[!]`/`[~]` checkboxes; KEY/gallery screenshot selection; redaction via
   `redactEvidenceObject`; resolved object ids from `objects_to_create.json`).
2. Zero fail/blocked → one-line `reverification_report.md`, no manifest/agent.
3. New `qa-repro-reporter` agent (Sonnet; Read/Bash/Write) defined in
   `.github/agents/` and mirrored to `.claude/agents/`; writes the prose report aligning
   clusters to `final_report.md`.
4. `runStage.mjs` gains a `repro_report` STAGE_HANDLERS entry (NOT in workflowState
   `STAGES`), modeled on `runSuggestionGeneration`, emitting `SPAWN_MANIFEST: <path>`.
5. `run.sh` runs `repro_report` after `final_report`, before `suggestion_generation`; plus a
   standalone `--repro-report <ISSUE_KEY>` backfill flag (resolves run dir, deletes stale
   report, runs only that stage through the orchestrator loop).
6. `SKILL.md` documents Stage 8.6 + outputs + the `--repro-report` flag;
   `templates/reverification_report.md` format-spec template added.
7. TDD: `scripts/test/reproReportBuilder.test.mjs` (unit, temp-dir fixtures) +
   subprocess smoke test for the `repro_report` stage handler.
8. CONTEXT.md glossary: Re-verification report, Re-verification dossier, Defect cluster,
   Join sidecar.

## Constraints / non-goals (from source spec)

- Does NOT replace/restructure `final_report.md`.
- Does NOT change the `qa-scenario-executor` contract or `result.json` schema.
- Does NOT revive/populate the dormant product-defect store (documented trade-off / ADR offer).
- Does NOT cover passing scenarios (fail+blocked only; passes that flagged a finding carry
  `status: "fail"` already).
- Does NOT re-run browser tests — built purely from on-disk artifacts (backfillable).
- Functional-programming + TDD project conventions apply (see CLAUDE.md): pure join core,
  I/O at edges, immutability, tests before implementation.
