# Handoff — QPO v5 frozen replay

## Goal

Lock a go/no-go on whether Dynamic-template-v5 can later become a Frozen-evidence substitute for the Current QPO pipeline, by replaying v5 against the already-frozen golden-backtest-v1 evidence for BCVE-6124, BCFR-4963, and BCED-5432 and scoring those plans with the same Plan-quality score judges. If go, leave a replacement-boundary spec. This effort runs the replay and score; it does not merge v5 into production.

Canonical map: [Dynamic-template-v5 frozen replay go/no-go](../../.scratch/qpo-v5-frozen-replay/map.md).
Approved plan: [Replay campaign stack (tickets 15–18)](../superpowers/plans/2026-08-17-qpo-v5-frozen-replay.md).
Trial sequence: [.scratch/qpo-v5-frozen-replay/issues/17-trial-command-sequence.md](../../.scratch/qpo-v5-frozen-replay/issues/17-trial-command-sequence.md).

## Stage status

- Plan: `docs/superpowers/plans/2026-08-17-qpo-v5-frozen-replay.md`
- Numbered stage stack (1–5): closed on `wayfinder/qpo-v5-frozen-replay`.
- Full-cohort Replay campaign `report` is `REPORT_READY`. Digest `817cf7d0b2db4b1a1712072981ec351a81341982922ddb7f1179cee8c27b2397`.
- Official Case scores (from that digest):
  - BCVE-6124: golden recall `0.5939086294416244` (floor `0.537`) pass; unsupported rate `0.6029411764705882` (cap `0.580`) fail; `similarity_bar` fail; `cost_bar` pass; contamination 0.
  - BCFR-4963: golden recall `0.7621776504297995` (floor `0.298`) pass; unsupported rate `0.06711409395973154` (cap `0.295`) pass; both bars pass; contamination 0.
  - BCED-5432: golden recall `0.6399176954732511` (floor `0.539`) pass; unsupported rate `0.9787234042553191` (cap `0.990`) pass; both bars pass; contamination 0.
- Cohort verdict written to `docs/superpowers/plans/evidence/qpo-v5-frozen-replay/go-no-go.md`: scored **no-go** (BCVE Similarity-bar fail). Operator (2026-08-18) proceeds toward Dynamic-template-v5 anyway. Product replacement is a new workstream: [2026-08-18-qpo-v5-product-replace.md](2026-08-18-qpo-v5-product-replace.md).
- BCED Trial 3 attempt 1 is score-eligible. `EVALUATION_COMPLETE`, reconciliation `valid`. Exact: golden 0/171, defects 0/13, generated 0/58 (all unsupported). Semantic: golden 102 `covered_semantic` / 64 missing / 5 `needs_human_review`; defects 4 `covered_semantic` / 7 missing / 2 review. Eligible recon 106/235. Contamination 0. Exact digest `867877a1ee1c0f6a642cbb183dc09f5837dd91b877c798f1100c9d3b71d61b27`; semantic `d615f80e2c15dbecf0f86d754dca2c436602edd85041319c382e6324e8a3c742`; reconciliation `5bb7d0731d447ad33ea4448f78ede24ddccac92b99303d567bdf02f94f605808`.
- **Operator override (2026-08-17):** remaining configured cases ran after the BCVE Similarity-bar fail. Recorded in the go-no-go.
- Integration branch: `wayfinder/qpo-v5-frozen-replay` (worktree kept at `/Users/xuyin/.grok/worktrees/repository-qa-skills/2026-08-17-de0a706c`)

## Branch + PR

- Branch: `wayfinder/qpo-v5-frozen-replay`
- Session worktree: `/Users/xuyin/.grok/worktrees/repository-qa-skills/2026-08-17-de0a706c` (standalone Grok clone; own `.git`)
- Linked worktree for durable CLI writes: `/Users/xuyin/Documents/Repository/qa-skills/.worktrees/qpo-v5-frozen-replay` (primary repo, same branch). Run adapter / v5 generate / bind / evaluate / report from here.
- PR: none to `m2021` / `main`. Stay on the integration branch. Do not open a stage PR.

## Environment & ports

- Primary checkout output (durable): `/Users/xuyin/Documents/Repository/qa-skills/output/`
- Replay campaign: `/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/dynamic-template-v5-replay/`
- Live v5 generate: `/Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator-dynamic-template-v5/<CASE>/runs/dynamic-template-v5-replay-<CASE>-t<N>-a<M>/`
- BCVE adapter receipt SHA: `0cc4397862142c79c272657f4a3d0e3c8f8ce75ae6faafc7d36c3584acb9bee4`
- BCFR adapter receipt SHA: `21c84d0ff3cf1c3aa9dfe5ccbcdea98791ab8e1f6f2100eb84e5e5de44d94752`
- BCED adapter receipt SHA: `83d62d3a57143db6e4f7767fbd95b6f988f8c4aee02754aedfc1b4fac08bd5bb`
- BCED Trial 3 receipts: exact `867877a1ee1c0f6a642cbb183dc09f5837dd91b877c798f1100c9d3b71d61b27`; semantic `d615f80e2c15dbecf0f86d754dca2c436602edd85041319c382e6324e8a3c742`; reconciliation `5bb7d0731d447ad33ea4448f78ede24ddccac92b99303d567bdf02f94f605808`
- Full-cohort official report digest: `817cf7d0b2db4b1a1712072981ec351a81341982922ddb7f1179cee8c27b2397`
- Template SHA (bind/verify): `7900a598e3ad481ff778be8ead61808513fa5a460f6db3741b28cf2ab1f8e3a2`
- Dashboard if needed: `http://127.0.0.1:4317/`
- Consult: `CONTEXT.md`, plan-quality README, dynamic-template-v5 README, ticket 19, `campaigns/dynamic-template-v5-replay/bars.json`

## Done (with evidence)

- [x] Named destination and resolved tickets 01–19 — `.scratch/qpo-v5-frozen-replay/`
- [x] Stages 1–5 merged into the integration branch (PRs #727–#731)
- [x] BCVE / BCFR / BCED adapters and three score-eligible trials each (see prior handoff and Stage status)
- [x] Projector pause fix (staged, not committed): `evaluation_paused` on a generator-marked attempt restores `generator_completed`
- [x] Operator directed continuation of BCFR-4963 then BCED-5432
- [x] BCED Trial 3 attempt 1 generate (`replay-BCED-5432-t3-a1`), analyze + draft (2 calls, 20 risks, 58 scenarios), journey-comment title fix so `validateDynamicPlan` passed, `verify` ok, `bind` `GENERATOR_COMPLETE`
- [x] BCED Trial 3 `evaluate`: first call `CAMPAIGN_LEASE` after inbox materialize; four judges wrote inbox; second `evaluate` `EVALUATION_COMPLETE`; reconciliation `valid`. Live run: `output/qa-plan-orchestrator-dynamic-template-v5/BCED-5432/runs/dynamic-template-v5-replay-BCED-5432-t3-a1/`
- [x] Full-cohort `report --campaign dynamic-template-v5-replay` → `REPORT_READY`, digest above
- [x] Replaced `docs/superpowers/plans/evidence/qpo-v5-frozen-replay/go-no-go.md` from that `preliminary.sha256`

## Remaining (ordered)

1. Replay wrap-up ships from this branch toward `main` (comparison board, go-no-go operator note, projector pause fix).
2. Product replacement is **not** this branch. Continue from [2026-08-18-qpo-v5-product-replace.md](2026-08-18-qpo-v5-product-replace.md) and chart a new wayfinder map.

## Deviations

- Operator overrode ticket-11 Case-gated early stop: remaining cases ran after a BCVE Similarity-bar fail. Recorded in the go-no-go (BCVE still failed its bar; later cases were operator-continued and both passed both bars; cohort remains no-go).
- This Grok checkout is a standalone clone. Stock adapter/campaign CLIs from the clone write worktree `output/`. Always `cd` to `/Users/xuyin/Documents/Repository/qa-skills/.worktrees/qpo-v5-frozen-replay` for durable verbs.
- After `EVALUATION_PAUSED`, `lease.release()` still throws `CAMPAIGN_LEASE: terminal event must be appended before release` because `generator_completed` is not a releasable terminal. Semantic inbox is already on disk. Run the four judges, then `evaluate` again. BCED t3-a1 hit this; second `evaluate` completed.
- Named `qa-plan-comparator` / `qa-gap-analyzer` spawn types failed with "Unknown subagent type"; dispatch those judges as `general-purpose` writing `{role, verdicts}` only (`covered`|`missing` for every exact golden/defect id). Generated rows are not re-scored.
- BCED T3 draft put RISK comments on the same line as `* <Pn> title`, which made Journey segments fail `validateDynamicPlan`. Comments were moved onto the following line before `complete` / `verify` / `bind`.

## Awaiting human confirmation

- none for the replay wrap-up. Operator directed ship-to-main and deferred product replacement to a later wayfinder map.

## Gotchas & landmines

- Do not say “dynamic workflow” for v5. Use **Dynamic-template-v5**.
- **Trial** is the scored identity. An attempt is a retry inside a trial. Do not add a canary.
- Do not rerun Current QPO. Do not recapture Jira / Confluence / GitHub / Figma / wiki / XF.
- Do not treat campaign-pooled `metrics` as official.
- Do not rewrite `events.jsonl` or bound generator copies.
- Do not stage unrelated deletions (`output/`, `.superpowers/sdd/…`) or untracked `output.tar.gz` / `.codex/config.toml`.
- Staged but uncommitted on the Grok worktree: projector pause fix, this handoff, full-cohort `go-no-go.md`.
- Do not graduate `replacement-boundary.md` on a no-go.
- Recorded `verify` defaults `--expected-source-sha` to the BCIN-8194 digest. Always pass the adapter receipt SHA.
- BCED golden leaves are long Current-QPO xmind oracles; exact match stayed 0/171 on T1 and T3 (T2 was 4/171). Semantic recovered the Case score over the 0.539 floor. The unsupported cap is 0.990 because the Current-QPO baseline unsupported rate is 0.940.

## Next command to run

```
# Replay wrap-up is the ship-to-main PR from this branch.
# For product replacement, open docs/handoffs/2026-08-18-qpo-v5-product-replace.md
```
