# Replay vs Current QPO scoreboard

Local HTML comparison of **Dynamic-template-v5 replay** against **Current QPO** (`golden-backtest-v1`) for BCVE-6124, BCFR-4963, and BCED-5432. Official Replay Case scores, `bars.json` floors/caps, and per-trial exact/semantic/recon/cost sit in `data/comparison.json`.

This is a decision board. It is not the production QA-plan pipeline.

## Serve (required)

The page loads `data/comparison.json` with `fetch`. Open it over HTTP, not `file://`.

From the repository root:

```bash
python3 -m http.server 8765
```

Then open:

http://127.0.0.1:8765/docs/superpowers/plans/evidence/qpo-v5-frozen-replay/comparison/

From this folder instead:

```bash
cd docs/superpowers/plans/evidence/qpo-v5-frozen-replay/comparison
python3 -m http.server 8765
```

Then open http://127.0.0.1:8765/

Any free port works. Stop the server with Ctrl+C.

## How to read it

- Orange = Dynamic-template-v5 replay. Blue = Current QPO baseline.
- Click a case to open recall / unsupported / call / token rulers and the trial table.
- Click a trial row for side-by-side exact, semantic, recon, and cost.
- Higher golden recall is better. Lower unsupported rate is better.
- Tokens on both arms are estimated-byte rollups, not billed usage. Replay wall is often unfinalized (`—`).

## Refresh the numbers

`data/comparison.json` is a snapshot of:

- `output/plan-quality/dynamic-template-v5-replay/reports/preliminary.json` (digest recorded in the JSON)
- `output/plan-quality/golden-backtest-v1/reports/breakdown/<CASE>.json`
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/dynamic-template-v5-replay/bars.json`
- per-trial `evaluations/.../exact.json`, `reconciliation.json`, and `run_report.json`

Do not live-read the huge evaluation receipts in the browser. Re-extract a new snapshot if a later official `report` lands.

## Files

```
comparison/
├── README.md
├── index.html
├── data/comparison.json
├── src/{main,render,bars,format}.js
└── styles/{tokens,layout,components}.css
```
