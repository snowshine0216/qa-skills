# What run-trace and skillRegistry contract must qa-wdio-author copy?

Type: research
Status: resolved
Blocked by:

## Question

What is the minimum contract so a `qa-wdio-author` run's whole trace is visible on the run dashboard the way QPO and qa-browser-test are — not merely a row on L0?

Cover: `output/qa-wdio-author/<FEATURE>/runs/<id>/` minting, `run.json`, `trace.jsonl` event kinds, cost-channel filename (`cost_events.jsonl` vs `events.jsonl`), `tools/run-dashboard/skillRegistry.mjs` pipeline + phaseNotes, halt files that `lib/run-trace/operatorHalt.mjs` already classifies vs a new marker, `operator_request`, `run_report.json` + durable `runs/` copy, invocation allowlist, declared io.

Authority is `tools/run-dashboard/README.md`, `lib/run-trace/`, `tools/run-dashboard/skillRegistry.mjs`, and one QPO plus one QBT instrumenter. Do not invent a third cost filename.

## Answer

An L0 row appears as soon as a managed directory exists at `<primary-checkout>/output/qa-wdio-author/<FEATURE>/runs/<run-id>/` with `run.json`. A QPO/QBT-style L2 ledger additionally requires a `skillRegistry` entry whose `pipeline`, `phaseNotes`, and `costEvents` are one fact, `cost_events.jsonl` (not QBT’s `events.jsonl`), a closed `trace.jsonl`, per-stage declared io plus an invocation allowlist, `operator_request` or `operator_request_capture`, operator-ask text as `HALT_REASON:` + `NEXT_ACTION:` with a `phase_halt` step (do not add `ASK_MARKERS`), and `generateRunReport` writing `run_report.json` plus the durable twin under `<primary-checkout>/runs/qa-wdio-author/<FEATURE>/<run-id>.json`. Without the registry triple, L2 lists only stages that already left a trace and looks complete.

Findings: [04-run-trace-skillregistry-contract.md](../research/04-run-trace-skillregistry-contract.md) on `research/qa-wdio-author-04-run-trace` (`f9af1043cadce3b8d31bb26899d868b217ab1b3b`).
