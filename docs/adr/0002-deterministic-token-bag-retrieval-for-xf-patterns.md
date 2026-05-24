# Deterministic token-bag retrieval for XF patterns; no LLM at the retrieval layer

The XF reservoir built for QPO Phase 4.5 is computed by deterministic code: feature keyword bag = lowercased, alphanumeric-split tokens from approved run-local sources {Jira labels ∪ Jira components ∪ Phase 1 Source-Family Analysis text ∪ Jira summary ∪ Jira description ∪ Phase 4b draft text ∪ coverage ledger}. Text sources are mechanically capped before tokenization; the final sorted bag is capped to 400 tokens and emitted in `<runDir>/xf_feature_keyword_bag.json` with per-source char counts and pre-dedupe token counts. Retrieval matches that bag against each article's `applies_to_keywords` with overlap count ≥ `minimum_keyword_overlap` (default 2). Universal-tier articles (`applies_to_keywords: []`) bypass the check. Non-universal XF tiers (`domain_tagged`, `core`, `edge`) share the same overlap behavior for now. We rejected LLM-based retrieval (embeddings, "given feature context, which patterns apply?") because it would silently drop patterns before the auditor sees them, breaking the audit-table guarantee that every reservoir pattern receives exactly one verdict.

## Consequences

- Retrieval is debuggable, fast, and identical across runs.
- Keyword overlap is dumb — relies on humans curating `applies_to_keywords` well. Stage B's promotion-review rubric (§7.2) treats keyword breadth as a question the reviewer must answer.
- Broader input sources increase recall, but the mechanical per-source caps and final sorted-token cap bound overmatching and keep the query reproducible.
- Retrieval has one canonical article field: `applies_to_keywords`. During Stage A compatibility, catalog build derives it from `applies_to_feature_keywords` when absent and persists the normalized value in `knowledge/_catalog.json`; projection reuses the same helper for validation parity. `applies_to_scenario_keywords` remains prompt/debug metadata and does not contribute to overlap by default.
- `core` and `edge` preserve useful author intent without adding hidden ranking, priority, or matching differences. Their default `minimum_keyword_overlap` is `2`, same as `domain_tagged`.
- An empty reservoir is a valid outcome; Phase 4.5 does NOT fall through to LLM inference to "find something to audit". Empty reservoirs render literally in the audit section.
- A selected article that cannot be projected into an auditor-ready reservoir entry is not silently dropped. Phase 4.5 writes `reservoir_status: failed` with a structured `reservoir_failure` naming the slug and validation problem. The `FQPO_XF_RESERVOIR_OPTIONAL=1` bootstrap escape hatch applies only to missing/unavailable knowledge setup before article selection, not to projection validation failures.
- Phase 4.5 runs `strategy-knowledge reindex` before token-bag retrieval. Reindex failure is never treated as an empty reservoir, including when `FQPO_XF_RESERVOIR_OPTIONAL=1` is set, because reading a stale catalog would make deterministic retrieval deterministic over the wrong input.

## Considered options

- **Embedding match.** Rejected — gains accuracy, loses the "every pattern got a verdict" guarantee, removes reviewer leverage.
- **Phase-0.5 "extract feature keywords" step.** Rejected — Phase 4.5 can reuse already-existing run artifacts directly. A dedicated LLM extraction step adds another lossy retrieval gate before the auditor.
- **Manual or best-effort reindex.** Rejected — both allow stale `_catalog.json` to silently hide eligible XF articles.
