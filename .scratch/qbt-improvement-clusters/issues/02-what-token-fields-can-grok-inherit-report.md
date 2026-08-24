# What token fields can Grok inherit report into Run-level usage?

Type: research
Status: resolved
Blocked by:

## Question

qa-browser-test today does not ask children to write `usage.json`. `usageEstimator` fills per-unit sidecars from prompt + response length (`estimated_chars_div_4`), often with `model: claude-opus-4-7` while dispatch receipts say `runtime: grok` / `model: grok-4.6`. Batch waves skip the first unit with `prompt_not_found`. Cache columns are 0 because they are not estimable from text.

What token fields can a Grok inherit child actually surface today (parent-attested receipt, session meter, `## Usage` block, tool-use counts)? Which of input, output, cache_read, cache_creation, and tool_uses are real versus estimated? What is the smallest seam that can stamp the dispatch-receipt model onto `usage.json` and stop `prompt_not_found` on the first member of `spawn_manifest_exec_batch.json`?

Primary sources: ADR 0029, `docs/reference/grok-subagent-dispatch.md`, `usageEstimator.mjs`, `atomicUnitCommit.mjs`, `runUsageAggregator.mjs`, dispatch receipts under the four harvest runs. Not vendor blogs.

## Answer

A Grok inherit child does not surface token fields. Parent-attested receipts are real for `runtime` / `model` only (`grok` / `grok-4.6`). No session meter exists in the spawn contract. QBT does not ask executors for `## Usage`. [[Run-level usage]] is `estimated_chars_div_4` (cache hardcoded 0, `tool_uses` from `steps_total`) stamped `claude-opus-4-7` despite Grok receipts.

`prompt_not_found` on the first member of `spawn_manifest_exec_batch.json` is a **late re-commit** after the single batch file is overwritten, not a first-commit miss. On BCIN-9016, scenario-10/15/20 were estimated, then a later `commitUnit` zeroed them; `attempts/1/result.json.prompt.txt` and the sibling receipt remain.

Smallest seam: `estimateUnitUsage` / `writeUsageSidecars` fall back to that attempt prompt sidecar and stamp `model` from the receipt. Do not require Grok `cache_read`. Nested strategy-test stage rows stay v1 timing-only.

Findings: [02-what-token-fields-can-grok-inherit-report.md](../research/02-what-token-fields-can-grok-inherit-report.md) on `research/qbt-grok-usage-fields` (`4e522105`).

## Comments

- 2026-08-24: charting session dispatched research on throwaway branch `research/qbt-grok-usage-fields`. Findings land at `.scratch/qbt-improvement-clusters/research/02-what-token-fields-can-grok-inherit-report.md`.
- 2026-08-24: research returned. Resolved. Unblocks [What Run-level usage contract replaces opus estimates?](04-what-run-level-usage-contract-replaces-opus-estimates.md).
