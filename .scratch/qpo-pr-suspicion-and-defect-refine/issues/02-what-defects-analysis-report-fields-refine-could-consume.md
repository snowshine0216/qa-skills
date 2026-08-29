# What structured fields does a defects-analysis report carry that Refine could consume?

Type: research
Status: resolved
Blocked by:

## Question

QPO does not read `output/defects-analysis/` today. [[Refine]] hashes regular files under that feature's QPO `context/`. `qa-plan-gap-miner` already pairs `qa_plan_final.md` with `output/defects-analysis/<KEY>/<KEY>_REPORT_FINAL.md` **when the keys match**, and it does not rewrite the plan.

What machine-readable or stable prose fields does a `defects-analysis` final report (and siblings under the same run: `task.json`, `run.json`, `context/`, `*_REPORT_FINAL.md`) actually carry that a later Refine ingest could bind to — failure mechanism, causal PR, surface (`/edit` vs consumption), oracle gap, linked/parent keys?

Answer from `skills/defects-analysis/` (SKILL.md, `reference.md`, report rubric, phase writers, a real report under the primary checkout `output/defects-analysis/` if one exists). Also record:

1. The exact canonical path and run-key identity (`<FEATURE_KEY>` vs defect key vs other).
2. Whether a Defect-typed input becomes `single-defects-analysis` / `issue_class` instead of a feature report.
3. What gap-miner requires to resolve the defects report (`resolveInputs.mjs`).
4. Any existing copy/ingest into QPO `context/` (expect none; prove it).

Do not design the ingest. Facts only.

## Answer

Canonical path is `output/defects-analysis/<run-key>/`. Feature-keyed runs can emit `*_REPORT_FINAL.md`; a Defect/Bug input is `issue_class` and delegates to `single-defects-analysis` (no 12-section feature report). Gap-miner pairs same-key plan + `output/defects-analysis/<KEY>/<KEY>_REPORT_FINAL.md` and does not rewrite the plan. Bindable JSON includes `defect_index` (key/summary/status/priority/`pr_links`) and `top_risky_prs`; there is no field named failure mechanism, `/edit` vs consumption, or oracle gap. Parent key is dropped from index rows. QPO Refine hashes that feature run’s `context/` only; QPO never reads `output/defects-analysis/`.

Findings: [02-what-defects-analysis-report-fields-refine-could-consume.md](../research/02-what-defects-analysis-report-fields-refine-could-consume.md) on `research/qpo-defects-analysis-report-shape` (`79e4d757`). Copied into this checkout; isolation worktree commit is not in this repo object store.

## Comments

- 2026-08-28: charting session dispatched research on throwaway branch `research/qpo-defects-analysis-report-shape`. Findings land at `.scratch/qpo-pr-suspicion-and-defect-refine/research/02-what-defects-analysis-report-fields-refine-could-consume.md`.
- 2026-08-28: research returned. Resolved. Isolation worktree `/Users/xuyin/.grok/worktrees/repository-qa-skills/subagent-01a0462a-93c4-7a03-8553-74bd54bd6744`.
