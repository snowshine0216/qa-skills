# Cost Tracking

qa-browser-test reuses `lib/cost-tracker/` infrastructure end-to-end. Three artefacts participate:

**Stage events (`<runDir>/events.jsonl`)** — `beginStage` / `finishStage` append `buildStartEvent` / `buildEndEvent` records. Idempotent: duplicate `(kind, stage, attempt[, id])` lines are skipped on resume. Per-scenario `scenario_start`/`scenario_end` events and per-resume `progress` checkpoints share the `(stage, attempt)` triplet but key uniquely on their `id` field (scenario id or resume_count).

**Per-unit usage sidecars** — after each Stage 5 object commit and each Stage 6 scenario commit, the orchestrator (via `commitUnit`) writes `objects/<name>/usage.json` or `scenarios/<id>/usage.json` using the **`usageEstimator`** module. Token counts are character-length estimates (≈4 chars/token) with `tokens_source: "estimated_chars_div_4"` (or `"estimator_skipped"` + `skip_reason` when inputs are missing). Cache and tool counters are `unavailable` unless a provider/agent report supplied them. Dispatch-receipt `model` / `model_source` win over the caller default. Duration comes from admitted attempt timestamps (`timing_source`, often `orchestrator_envelope`) — that envelope is not billed browser-active time.

**Derived run usage (`<runDir>/run_usage.json`)** — seeded at Stage 1 by `seedRunUsageFile`. After each unit commit and at Stage 8 entry, `runUsageAggregator.aggregateRunUsage` sums admitted dispatched attempts only (execution-scope selected units; skipped object-creation is `not_applicable_keys`, not missing). Totals keep measured vs estimated vs N/A vs total-only provenance. Set `QA_BROWSER_DISABLE_RUN_USAGE_AGGREGATE=1` to skip aggregation.

Stage 8 publishes a deterministic `<runDir>/cost_report.{json,md}` snapshot from events + sidecars (including per-unit `duration_ms` and occupied-interval union/gap diagnostics) **before** dispatching `qa-run-summarizer`. The summarizer copies the Cost Summary from that snapshot. Stage 8.5 (`improvement-suggester`) reads the same QBT snapshot as primary; the nested strategy-test cost report is secondary knowledge-session cost.
