# Does the replay get its own plan-quality campaign identity?

Type: grilling
Status: resolved
Blocked by: 01

## Question

Once we know how evaluate binds a plan, does the v5 replay live under a new plan-quality campaign identity, or can it reuse golden-backtest-v1 without touching measured receipts?

The destination forbids corrupting the existing scored trials. The answer should name the campaign id, output root, and what it may share with golden-backtest-v1 (frozen inputs, answer sets, judges) versus what it must mint (trial identities, evaluations, reports).

## Answer

Yes. The replay is a Replay campaign, not golden-backtest-v1.

- Campaign id: `dynamic-template-v5-replay`
- Output root: `/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/dynamic-template-v5-replay/`
- Tracked config: `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/dynamic-template-v5-replay/campaign.json`
- Lane: `unified`
- Cases: BCVE-6124, BCFR-4963, BCED-5432
- Three Trials per case; `canaries` and `historical_canaries` stay empty
- golden-backtest-v1 stays read-only

Share, read-only, by pointer: Frozen evidence (tracked corpus / matching `approved-inputs/` after materialization — not primary `frozen-inputs/`), answer sets (`golden_root`, `defects_root`, `cases.json`), Plan-quality score judges, and the locked `design_sources` / `capture_contracts` metadata.

Mint: the sibling `campaign.json` (do not clone golden-backtest-v1 canary lists), this campaign's journal, Trial identities, evaluations, reports, and an output-root lock that records the source campaign.

Never: write `output/plan-quality/golden-backtest-v1/`; copy the portable corpus under the new campaign id; recapture; mint a fake Current QPO `qpo-binding.json`.

Reuse of golden-backtest-v1, or a new lane on it, would append the measured journal. What `model_policy` and `stop_gates` the sibling `campaign.json` may declare is [What may the Replay campaign declare for model policy and stop gates?](12-replay-campaign-model-policy.md). Official vs analyst labeling is [How does official vs analyst labeling apply on the Replay campaign?](13-official-vs-analyst-label.md).

## Comments

- 2026-08-17: claimed. Grilling opened on campaign identity for the v5 replay. Facts from [Can plan-quality evaluate score a v5-generated plan?](01-evaluate-score-v5-plan.md): stock `evaluate --campaign golden-backtest-v1` always writes the primary checkout tree `output/plan-quality/golden-backtest-v1/` (append-only `events.jsonl`, rewritten `campaign-state.json`, `evaluations/`, leases). `PLAN_QUALITY_OUTPUT_ROOT` cannot redirect a production campaign; override must equal `primary/output/plan-quality/<campaign>`. A new lane under golden-backtest-v1 still appends that same journal. Campaign id must match `/^[a-z0-9][a-z0-9-]*$/`. Portable corpus root is `campaigns/<campaign_id>/frozen-inputs`, so a new campaign cannot adopt golden-backtest-v1's lock identity; it may read that corpus. Answer-set paths and Plan-quality score judges can be shared by pointer. Ticket 05 already forbids a canary or pilot. The reduced-generator evaluate seam stays fog.
- 2026-08-17: Q1 = new campaign identity. golden-backtest-v1 stays read-only. Reuse and a new lane are rejected because both write the measured journal. Round 2 asks slug, share/mint, lane, and whether the identity is a tracked sibling `campaign.json`.
- 2026-08-17: Q2 = `dynamic-template-v5-replay` (output root `output/plan-quality/dynamic-template-v5-replay/` on the primary checkout). Q3 = share Frozen evidence, answer sets, judges, cases, and locked design/capture metadata by pointer; mint journal, Trial identities, evaluations, reports, tracked `campaign.json`, and an output-root lock that records the source; pointer-read the corpus, do not copy it or write golden-backtest-v1. Q4 = lane `unified`. Q5 = tracked sibling `campaigns/dynamic-template-v5-replay/campaign.json`. Canaries stay empty (ticket 05). Confirmation asked before resolve.
- 2026-08-17: operator confirmed the lock. Glossary: Replay campaign. Graduated [What may the Replay campaign declare for model policy and stop gates?](12-replay-campaign-model-policy.md) and [How does official vs analyst labeling apply on the Replay campaign?](13-official-vs-analyst-label.md). Resolved.
