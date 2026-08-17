# What may the Replay campaign declare for model policy and stop gates?

Type: grilling
Status: resolved
Blocked by: 08

## Question

[Does the replay get its own plan-quality campaign identity?](08-replay-campaign-identity.md) mints a tracked sibling `campaigns/dynamic-template-v5-replay/campaign.json`. The loader requires `model_policy` and `stop_gates`. golden-backtest-v1's values describe Current QPO pipeline children (Codex Sol/high orchestrator, terra drafters, Sol reviewers) and stop gates (`inputs-locked`, `per-trial-terminal`, `reconciliation-review`, `enhancement-analysis-review`).

What may the Replay campaign declare so the file loads without claiming the Current QPO pipeline ran? Options include: copy those fields as unused vestiges; declare Dynamic-template-v5's four-call analyze/draft/review/refactor policy; or write minimal stubs and leave honest v5 provenance to the reduced-generator evaluate seam.

Do not clone golden-backtest-v1 canary lists. Do not mint a fake Current QPO `qpo-binding.json`.

## Answer

Declare the recorded Dynamic-template-v5 four-call policy. Do not copy Current QPO children. Do not invent Sol/terra slugs. Do not leave load-only stubs.

```json
"model_policy": {
  "generator": "dynamic-template-v5",
  "max_calls": 4,
  "analyze":  { "agent": "default", "model_source": "harness-default", "runtime": "codex", "required": true },
  "draft":    { "agent": "default", "model_source": "harness-default", "runtime": "codex", "required": true },
  "review":   { "agent": "default", "model_source": "harness-default", "runtime": "codex", "required": false },
  "refactor": { "agent": "default", "model_source": "harness-default", "runtime": "codex", "required": false }
},
"stop_gates": ["inputs-locked", "per-trial-terminal"]
```

No `model` field. Four-call ceiling lives in `max_calls`, not in `stop_gates`. Case-gated early stop stays on [Is the first replay one case or the full three-case cohort?](11-one-case-or-full-cohort.md). Drop `reconciliation-review` and `enhancement-analysis-review`. This ticket does not mint the sibling `campaign.json`.

## Comments

- 2026-08-17: claimed. Grilling opened on what the Replay campaign `campaign.json` may declare for `model_policy` and `stop_gates`. Facts: loader (`campaignConfig.mjs`) requires `model_policy` truthy and `stop_gates` an array, then freezes them; empty `{}` / `[]` load. After load, no generate / evaluate / report path reads `modelPolicy` or `stopGates`. Sol/high is enforced by `orchestratorReceipt.mjs` on Current QPO `run`/`resume`, not by this object. golden-backtest-v1 names Current QPO children (`orchestrator` Sol/high, terra drafters, Sol reviewers) and `inputs-locked`, `per-trial-terminal`, `reconciliation-review`, `enhancement-analysis-review`. Dynamic-template-v5 spawn manifests use `agent: "default"`; recorded BCIN-8194 `run_report` models are unmeasurable (`harness-default`). [May this experiment change the recorded v5 harness?](07-harness-change-policy.md) forbids retune. [Does the replay get its own plan-quality campaign identity?](08-replay-campaign-identity.md) mints the sibling file and forbids claiming Current QPO ran. [Is the first replay one case or the full three-case cohort?](11-one-case-or-full-cohort.md) already noted those stop gates are per-trial/input, not Case-gated early stop. Official vs analyst stays [How does official vs analyst labeling apply on the Replay campaign?](13-official-vs-analyst-label.md). The reduced-generator evaluate seam is still fog.
- 2026-08-17: Q1 = declare the recorded four-call policy (option 2). Do not copy Current QPO children. Do not invent Sol/terra slugs. Do not leave load-only stubs. Round 2 asks the `model_policy` shape and which `stop_gates` names are true for this replay.
- 2026-08-17: Q2 = recorded roles plus budget (option 1). Q3 = `inputs-locked` and `per-trial-terminal` only (option 1). No new glossary term: Dynamic-template-v5 and Replay campaign already name this. Confirmation asked before resolve.
- 2026-08-17: operator confirmed the lock. No new glossary term. Resolved.
