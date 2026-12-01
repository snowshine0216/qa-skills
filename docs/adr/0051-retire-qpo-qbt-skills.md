# Retire qa-plan-orchestrator, qa-browser-test and companion skills

## Status

Accepted — 2026-10-29. Supersedes the qa-plan-orchestrator and qa-browser-test
ADRs for current behavior; those ADRs remain as history.

## Decision

Delete these skills, their tests, their owned agents and the infrastructure that
served only them:

- `qa-plan-orchestrator`, `qa-browser-test`, `qa-plan-gap-miner`,
  `qa-artifact-map`, `android-jobs-analyze` (`ci-batch-report` was already
  removed in `d8a69d816`).
- 33 agents in `.claude/agents`, `.github/agents` and `.codex/agents` that only
  these skills dispatched.
- The qpo/qbt size ratchets, the trace ratchet, the qbt environment fixture, the
  dynamic isolation gate, the parity-map and capability-fetch vitest setup
  files, and the `eval:*`/`ratchet:*` npm scripts that drove them.

The last commit that still has the code is tagged `pre-qpo-qbt-retirement`.

## What moved instead of being deleted

| From | To | Why |
|---|---|---|
| 11 pure qpo plan-contract modules | `lib/qa-plan-contract/` | qa-wdio-author validates plans with them |
| `qa-plan-orchestrator/benchmarks/knowledge-corpus` | `skills/strategy-knowledge/benchmarks/knowledge-corpus` | It evaluates the knowledge corpus; strategy-knowledge already ran it |
| feedback-evidence allowlist | `strategy-knowledge/.../feedbackEvidenceValidator.mjs` | The qbt producer is gone; sidecars on disk still get validated |
| `test-support/qpo-ratchet/{measure,parse}.mjs` | `test-support/module-measure/` | The functional size gate uses them |

## Consequences

- qa-summary and qa-wdio-author take a plan path from the operator. They still
  read existing `output/qa-plan-orchestrator/` runs, which are untracked and
  untouched.
- run-dashboard registers only qa-wdio-author. Other skills still render, with
  stages labelled by id. The plan-quality-trial run source is gone.
- strategy-object-inventory has no `sync-run` verb; strategy-test has no
  `rebind` verb. Both served only qa-browser-test runs.
- strategy-knowledge still accepts `--source qa-plan-orchestrator|qa-browser-test`
  so old run outputs can be collected; nothing new produces them.
- `tools/qa-plan-portal` is kept: it publishes any plan markdown by path, and its
  deployed service is outside this repository.

## Amendment — 2026-12-01

The repository's `tools/run-dashboard/` and `tools/qa-plan-portal/` directories
are retired. Read historical annotation records with
`node lib/run-trace/cli/runTrace.mjs annotations ...`.
