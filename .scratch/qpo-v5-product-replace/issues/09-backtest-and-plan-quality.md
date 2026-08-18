# How do frozen-evidence and plan-quality bind when the default generator is v5?

Type: grilling
Status: resolved
Blocked by: 01, 05

## Question

`--frozen-evidence-manifest` and golden-backtest-v1 `evaluate` today assume the Current QPO pipeline (`qpo-binding.json`, fourteen terminal phases). The Replay campaign already has a Reduced-generator binding and must not be written as golden-backtest-v1.

When Production generator substitution makes Dynamic-template-v5 the live default, what do frozen-evidence backtest and plan-quality evaluate bind to? Same Reduced-generator seam as the Replay campaign? Current QPO binding only when the flag selects that pipeline? A new production binding?

Do not mint a fake Current QPO `qpo-binding.json` for a v5 run. Do not append live default-on runs into golden-backtest-v1.

## Answer

`--frozen-evidence-manifest` stays intake-only. After materialize, the run follows the `generator` stamp (`simplified` or `comprehensive`). Default is still `simplified`. Frozen-evidence does not force Current QPO and is not refused on `simplified`.

This map does not mint a new plan-quality campaign. golden-backtest-v1 stays Current QPO only (real `qpo-binding.json`). Never append a live `simplified` run there. Never mint a fake 14-phase binding. Scoring `simplified` stays the Replay campaign Reduced-generator seam (or a later map). Live default-on runs are not auto-evaluated.

## Comments

- 2026-08-18: claimed. Grilling opened on frozen-evidence and plan-quality binding. Facts: `--frozen-evidence-manifest` materializes a locked set then runs the ordinary pipeline (today fourteen-stage). `simplified` ordinary pipeline is `0 → 0.5 → 1 → 2 → 2.5 →` v5 generate `→ 4.5 → 5b → 7`. golden-backtest-v1 `evaluate` requires Current QPO `qpo-binding.json` (14 terminal phases). Replay campaign uses Reduced-generator binding (`generator-binding.json`) and must not be written as golden-backtest-v1. Do not mint a fake `qpo-binding.json`. Do not append live default-on runs into golden-backtest-v1.
- 2026-08-18: Round 1 agreed. Q1 = frozen-evidence honors `generator` stamp. Q2 = no new campaign in this map; golden-backtest-v1 stays Current QPO only. Resolved.
