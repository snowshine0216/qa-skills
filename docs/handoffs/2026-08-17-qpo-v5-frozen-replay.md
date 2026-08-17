# Handoff — QPO v5 frozen replay

## Goal

Lock a go/no-go on whether Dynamic-template-v5 can later become a Frozen-evidence substitute for the Current QPO pipeline, by replaying v5 against the already-frozen golden-backtest-v1 evidence for BCVE-6124, BCFR-4963, and BCED-5432 and scoring those plans with the same Plan-quality score judges. If go, leave a replacement-boundary spec. This effort runs the replay and score; it does not merge v5 into production.

Canonical map: [Dynamic-template-v5 frozen replay go/no-go](../../.scratch/qpo-v5-frozen-replay/map.md).

## Branch + PR

- Branch: `wayfinder/qpo-v5-frozen-replay` (worktree `/Users/xuyin/.grok/worktrees/repository-qa-skills/2026-08-17-de0a706c`)
- PR: none yet
- Latest workstream commit: `dfdca956` (`docs: lock v5 harness as adapter-only and refresh handoff`). Prior: `ddb662c8`.

## Environment & ports

- Worktree root: `/Users/xuyin/.grok/worktrees/repository-qa-skills/2026-08-17-de0a706c`
- Primary checkout output (read and write durable runs here, never worktree `output/`): `/Users/xuyin/Documents/Repository/qa-skills/output/`
- Baseline campaign: `/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/`
- v5 record (BCIN-8194 only): `/Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator-dynamic-template-v5/BCIN-8194/`
- Tracker: local markdown under `.scratch/qpo-v5-frozen-replay/` (see `docs/agents/issue-tracker.md` Wayfinding operations)
- No services or ports required until a replay is actually run. Dashboard for existing runs is `http://127.0.0.1:4317/` if needed.
- Consult every session: `CONTEXT.md` (Plan-quality and reduced workflows), `skills/qa-plan-orchestrator/benchmarks/plan-quality/README.md`, `skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/README.md`, `docs/superpowers/plans/evidence/qpo-dynamic-template-v5/final-report.md`, `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/README.md`.
- HITL tickets use `/grilling` and `/domain-modeling`. Code slices go to an `implementer`. One non-research ticket per `/wayfinder` session.

## Done (with evidence)

- [x] Named the destination and charted the map — evidence: `.scratch/qpo-v5-frozen-replay/map.md` Destination + Notes (execution of replay/score is in-map; no production merge).
- [x] Resolved [Can plan-quality evaluate score a v5-generated plan?](../../.scratch/qpo-v5-frozen-replay/issues/01-evaluate-score-v5-plan.md) — evidence: `Status: resolved`; findings `.scratch/qpo-v5-frozen-replay/research/01-evaluate-score-v5-plan.md`. `evaluate` will not score a v5 plan in place. Do not mint a fake Current QPO `qpo-binding.json`. Need a new campaign identity plus a reduced-generator evaluate seam.
- [x] Resolved [How do golden-backtest-v1 frozen inputs project into a v5 six-family snapshot?](../../.scratch/qpo-v5-frozen-replay/issues/02-frozen-inputs-to-v5-snapshot.md) — evidence: `Status: resolved`; findings `.scratch/qpo-v5-frozen-replay/research/02-frozen-inputs-to-v5-snapshot.md`. Project via the trial-manifest materializer. XF and BCFR Figma are holes. Extra families drop. Do not use primary `frozen-inputs/` (unredacted BCVE wiki) or trial `qpo/xf_audit.json`.
- [x] Resolved [What cost and time denominators exist on the measured golden-backtest-v1 trials?](../../.scratch/qpo-v5-frozen-replay/issues/03-baseline-cost-denominators.md) — evidence: `Status: resolved`; findings `.scratch/qpo-v5-frozen-replay/research/03-baseline-cost-denominators.md`. Nine measured attempts: exact calls 12–19, wall ~59m–2h 12m, tokens estimated ~80k–121k. Use `run_report` metrics, not `cost_report.json`.
- [x] Resolved [What numerical bar counts as similar enough to go?](../../.scratch/qpo-v5-frozen-replay/issues/04-similarity-bar.md) — evidence: `Status: resolved` after operator confirmation; `CONTEXT.md` **Similarity bar**. Per case vs pooled baseline: contamination 0; Golden recall ≥ baseline − 0.05 (floors 0.537 / 0.298 / 0.539); unsupported rate ≤ baseline + 0.05 (caps 0.580 / 0.295 / 0.990). One weak case fails the cohort.
- [x] Added glossary terms Dynamic-template-v5, Current QPO pipeline, Frozen evidence, Plan-quality score, Frozen-evidence substitute, Similarity bar, Trial — evidence: `CONTEXT.md` section “Plan-quality and reduced workflows”.
- [x] Resolved [How many v5 trials per case?](../../.scratch/qpo-v5-frozen-replay/issues/05-trials-per-case.md) — evidence: `Status: resolved`; `## Answer` is three scored trials per case and no extra un-scored pilot or canary; operator agreed in-session after Q1/Q2. A failed generate is a new attempt under the same trial.
- [x] Graduated sequencing fog into [Is the first replay one case or the full three-case cohort?](../../.scratch/qpo-v5-frozen-replay/issues/11-one-case-or-full-cohort.md) — evidence: ticket exists; map **Not yet specified** no longer lists one-case vs full cohort.
- [x] Resolved [Is cost a go/no-go gate or only a diagnostic?](../../.scratch/qpo-v5-frozen-replay/issues/06-cost-as-gate.md) — evidence: `Status: resolved` after operator confirmation (Q1–Q7 + lock). Similarity bar is the only quality no-go. Miss the Cost bar → go-with-caveat. Glossary: Cost record, Cost bar, Go-with-caveat.
- [x] Resolved [May this experiment change the recorded v5 harness?](../../.scratch/qpo-v5-frozen-replay/issues/07-harness-change-policy.md) — evidence: `Status: resolved` after operator confirmation (Q1 adapter-only, Q2 keep recorded `prepare`). Glossary: Input adapter. Four-call ceiling stays, so Cost bar calls always pass.

## Remaining (ordered)

Frontier is open + unblocked + unclaimed. First by number wins. Claim (`Status: claimed`) before any work.

1. [Does the replay get its own plan-quality campaign identity?](../../.scratch/qpo-v5-frozen-replay/issues/08-replay-campaign-identity.md) — grilling, unblocked (01 resolved). Research recommends a new campaign under `output/plan-quality/<replay-id>/`. **Start here.**
2. [How may the adapter satisfy v5 XF and BCFR Figma without recapture?](../../.scratch/qpo-v5-frozen-replay/issues/09-xf-and-bcfr-figma-placeholders.md) — grilling, unblocked (07 resolved). Placeholders only; family-level N/A and dropped families are out of budget.
3. [How does a case score roll up when a case has more than one v5 trial?](../../.scratch/qpo-v5-frozen-replay/issues/10-case-score-aggregation.md) — grilling, unblocked (05 resolved as three scored trials). Plan-quality score rollup only; Cost bar rollup is already every-trial-must-clear.
4. [Is the first replay one case or the full three-case cohort?](../../.scratch/qpo-v5-frozen-replay/issues/11-one-case-or-full-cohort.md) — grilling, unblocked. Sequencing of the nine scored identities, not a tenth generate.
5. After those decisions, graduate fog into tickets for: the adapter, the reduced-generator evaluate seam, the replay run, scoring, and the go/no-go write-up. Those tickets do not exist yet.

Still fog (not tickets): replacement-boundary responsibilities after scores land; official vs analyst labeling on the new evaluate seam.

## Deviations

- Charting and the first grilling session began as uncommitted work on `main` in this worktree. Isolation onto `wayfinder/qpo-v5-frozen-replay` is done (`4c0b2047`).
- Research agents wrote on isolated worktrees (`research/evaluate-score-v5-plan`, `research/frozen-inputs-to-v5-snapshot`, `research/baseline-cost-denominators`). Findings were copied into this worktree’s `.scratch/qpo-v5-frozen-replay/research/`. Those throwaway branches are not required to continue.
- Map Notes override Wayfinder’s plan-only default: replay and score are in this effort. Shipping the substitute is not.
- First pass of ticket 05 used reconciliation-row Golden recall that counted needs-human-review rows (false BCED span 0.059). Official breakdown rates were substituted before close (within-case ranges 0.021–0.030). The 3-count rests on the golden-backtest-v1 contract and Dynamic-template-v5’s 7-point BCIN-8194 bounce, not on Current QPO pipeline already exceeding the 0.05 slack.

## Awaiting human confirmation

- none on closed tickets. Remaining grilling tickets are HITL and must not be answered by the agent.

## Gotchas & landmines

- Do not say “dynamic workflow” for v5. That name is the BCFR-4963 product path. Use **Dynamic-template-v5**.
- **Trial** is the scored generate-and-evaluate identity. Do not call it a repeat (v5 BCIN-8194 harness name) or add a canary/pilot. An attempt is a retry inside a trial and does not replace a missing trial.
- Do not rerun the Current QPO pipeline. Baseline is the existing scored golden-backtest-v1 trials.
- Do not recapture Jira / Confluence / GitHub / Figma / wiki / XF.
- Do not point recorded v5 `prepare` at golden-backtest-v1. Defaults stay pinned to BCIN-8194 and source SHA `494820dc299a3c01c3e8eb83c2763b0c89fc02c98fb65b392d1132f45ebe00d0`. Replay uses a wrapper or parameterized path; do not overwrite those defaults.
- Do not retune v5 prompts, gates, router, four-call ceiling, required six families, or ablation-v4 matchers. Family-set change is out of budget. Ticket 09 is placeholders only.
- Do not use `/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/frozen-inputs/` as adapter input — BCVE wiki staging still has credentials. Use the tracked corpus or matching `approved-inputs/` after `source_path` → `target_path` materialization.
- Do not copy a trial’s `qpo/xf_audit.json` into the v5 snapshot. That is Current QPO output, not Frozen evidence. Locked XF is empty `xf_knowledge.json`.
- Do not mint a synthetic 14-phase `qpo-binding.json` so stock `evaluate` will accept a v5 plan. Scoring under `--campaign golden-backtest-v1` would also append the measured journal. `PLAN_QUALITY_OUTPUT_ROOT` cannot redirect a production campaign.
- BCFR-4963 Figma is locked N/A. v5 has no family-level N/A and fail-closes if figma is missing.
- This worktree’s `git status` also shows large unrelated deletions (`output/`, `.superpowers/sdd/…`) and untracked `output.tar.gz` / `.codex/config.toml`. Do not stage those with this workstream.
- Per-case Golden recall baselines are pooled three-trial rates, not the campaign 0.53 blend: BCVE-6124 0.587, BCFR-4963 0.348, BCED-5432 0.589. BCED unsupported baseline is already 0.940, so its +0.05 cap is weak.
- Official per-trial Golden recall (NHR excluded, from campaign breakdowns): BCVE 0.606 / 0.580 / 0.576; BCFR 0.345 / 0.339 / 0.360; BCED 0.576 / 0.599 / 0.591. Campaign **trial variance 0.27** is max−min across all nine trials (0.606 − 0.339), not a within-case statistic.
- Dynamic-template-v5 BCIN-8194 was one un-scored pilot then three repeats, scored only with analyst/gap-miner retention (71–78%), never Plan-quality judges.
- Cost is not a no-go. Similarity bar miss → no-go. Cost bar miss → go-with-caveat. Cost record is generate `run_report` calls + estimated tokens on the scored attempt only. Case maxima: BCVE 19 / 115,944; BCFR 15 / 120,903; BCED 13 / 107,293. Wall and judge tokens never flip the verdict. Missing tokens cannot pass and must not be written as 0.
- Four-call ceiling is pinned, so Cost bar calls always pass (4 ≤ 13–19). Estimated tokens decide the Cost bar.

## Next command to run

```
/wayfinder .scratch/qpo-v5-frozen-replay/map.md
```

That claims [Does the replay get its own plan-quality campaign identity?](../../.scratch/qpo-v5-frozen-replay/issues/08-replay-campaign-identity.md) (first frontier ticket). Stay on `wayfinder/qpo-v5-frozen-replay`. One non-research ticket per session.
