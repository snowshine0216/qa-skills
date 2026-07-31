# Fix the BCIN-8194 live dashboard-eyeball findings before rerunning either arm

Paste this file as the next implementation-session brief.

## Goal

Fix the complete finding set from the exhaustive BCIN-8194 live audit, verify the repairs, and
merge them before starting a new comparison run. Then run a fresh exhaustive Arm A. Arm B remains
forbidden until that fresh Arm A finalizes cleanly.

Authoritative evidence:

1. [`dashboard-eyeball-findings-2.md`](../../handoffs/2026-07-31-bcin-8194-dashboard-eyeball-findings-2.md)
   — consolidated findings, severity/owner tables, dependencies, and incomplete checks.
2. [`dashboard-eyeball-findings-0.md`](../../handoffs/2026-07-31-bcin-8194-dashboard-eyeball-findings-0.md)
   — phases 0–4a and live backtest/retrieval evidence.
3. [`dashboard-eyeball-findings-1.md`](../../handoffs/2026-07-31-bcin-8194-dashboard-eyeball-findings-1.md)
   — Phase 4c, data loss, compression, and retained Phase 4a findings.
4. [`dashboard-eyeball.md`](dashboard-eyeball.md) — the updated post-fix rerun procedure.
5. [`2026-07-30-bcin-8194-annotation-fixes.md`](../../handoffs/2026-07-30-bcin-8194-annotation-fixes.md)
   — environment, history, and landmines.

## Do not mutate the evidence run

The blocked evidence run is:

```
output/qa-plan-orchestrator/BCIN-8194/runs/20260731T052706Z-a69402a8
```

Do not resume it, edit its `task.json`, `run.json`, `coverage_spine.json`, or generated plans, or
retrofit missing artifacts into it. It proves the current failures. The post-fix baseline must be
a newly minted run.

Preserve the two collapse decisions and knowledge drafts already in the working tree. Their
rationale evidence is exactly **“no rationale supplied”**; do not invent one.

## Implementation order

Use TDD throughout. One focused commit per coherent root cause is preferred.

### 1. Stop provenance data loss

- Parameterize fan-out manifest names by phase.
- Prove Phase 1, Phase 4a, and Phase 4c fan-outs writing to the same directory retain distinct
  manifests.
- Preserve existing single-agent naming.

### 2. Make review/refactor rounds immutable and traceable

- Phase 5a/5b reviewer and refactor cycles need monotonic round/attempt ids.
- Use immutable per-round draft, review, delta, sidecar, and rejected-output paths.
- Dispatch `qa-refactor` through the trace-aware path so LLM/cost events exist.
- Fix Phase 5b `latest_draft_path` to point at its accepted draft.

### 3. Fix value-equivalence from Phase 2.5 through Phase 7

- Feed recorded collapse rejections into every resolver retry.
- Normalize taxonomy disposition headings on both sides of the comparison.
- Never leave independently evidenced Library and Workstation routes as two representatives in one
  unresolved P0/P1 class. Use grounded promotions/singletons; do not invent parity.
- Add a BCIN-8194 regression proving the Library/Workstation spine reaches Phase 7 promotion.
- Phase 7 must write a halt document and blocking state when it refuses promotion.

### 4. Persist every halt and repair artifact

- Phase 0.5 UX halt/provisional decision.
- Phase 2.5 invalid-spine and rejection feedback.
- Phase 7 promotion refusal.
- Dashboard status must prefer the newest terminal trace event over stale task phase.

### 5. Complete declared outputs

Keep cached subagent-output discovery separate from the declared phase-output list.

- Phase 0: knowledge, runtime setup, request fulfillment, evidence state, support request.
- Phase 4c: preservation audit.
- Phase 4b: transformed draft.
- Phase 4.5: keyword bag, audit, summary, invariants, transformed draft.
- Phase 5a: review notes/delta, draft, preservation sidecar, refactor logs.
- Phase 5b: checkpoint audit/delta and draft.
- Phase 6: quality delta, draft, conditional preservation sidecar.

### 6. Make dashboard state explanatory

- Render failed-step names/details, fired provisional state, structured flag values, priority
  budget diagnostic, and Phase 6 advisories.
- Make every round and refactor leg distinguishable without timestamp inference.
- Preserve readable raw prompts and artifact links.

### 7. Repair retrieval, request parsing, and backtest semantics

- Explicit Jira-key syntax; reject timestamp/path fragments.
- Embed the full retained key set in GitHub dispatch.
- Stopword-filter and penalize same-feature self-citation in wiki retrieval.
- Rank XF feature terms before the 400-term cap and always emit `reservoir_status`.
- Carry timestamps/provenance for mutable Jira content and adjacency-associated GitHub evidence.
- Regenerate the backtest golden only after structured provenance proves the expected set.

### 8. Repair Phase 4a/4c contracts and telemetry

- State and validate exact fragment/setup indentation.
- Retry only missing/rejected shards.
- Record fragment usage outside plan markdown.
- Extract design vocabulary only from structured design-contract identifiers.
- Align similarity grouping with the merge licence or document the deliberate cost tradeoff.

## Verification

Run fresh, real output in the implementation turn:

```bash
npx vitest run skills/qa-plan-orchestrator/scripts/test/spine/ \
  skills/qa-plan-orchestrator/scripts/test/skillGovernance/
npx vitest run tools/run-dashboard/ lib/run-trace/
npm run ratchet:qpo
npm run ratchet:trace
npm test
```

Confirm failures in isolation before changing code when the machine has concurrent Vitest workers.
Do not accept a subprocess timeout as product evidence.

## Post-fix Arm A gate

After the fixes are merged, follow [`dashboard-eyeball.md`](dashboard-eyeball.md) to mint a fresh
Arm A with:

- `FQPO_EXHAUSTIVE_DRAFT=1`
- the same request file
- the same Figma URL
- `--allow-provisional-ux`
- `--as-of 2026-07-19`
- `--dry-run`

Arm A must produce and expose:

- `qa_plan_final.md`;
- `qa_execution_contract.json` when risk-vector eligibility requires it;
- wiki candidate or explicit already-current skip;
- finalization record and final summary;
- complete traceability back to the coverage spine.

Only after those checks pass may Arm B run with evidence reuse from the **new** Arm A.
