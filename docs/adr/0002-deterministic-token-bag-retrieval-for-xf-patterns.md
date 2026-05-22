# Deterministic token-bag retrieval for XF patterns; no LLM at the retrieval layer

The XF reservoir built for QPO Phase 4.5 is computed by deterministic code: feature keyword bag = lowercased, alphanumeric-split tokens from {Jira labels ∪ Jira components ∪ Phase 1 Source-Family-Analysis keywords}, matched against each article's `applies_to_keywords` with overlap count ≥ `minimum_keyword_overlap` (default 2). Universal-tier articles (`applies_to_keywords: []`) bypass the check. We rejected LLM-based retrieval (embeddings, "given feature context, which patterns apply?") because it would silently drop patterns before the auditor sees them, breaking the audit-table guarantee that every reservoir pattern receives exactly one verdict.

## Consequences

- Retrieval is debuggable, fast, and identical across runs.
- Keyword overlap is dumb — relies on humans curating `applies_to_keywords` well. Stage B's promotion-review rubric (§7.2) treats keyword breadth as a question the reviewer must answer.
- An empty reservoir is a valid outcome; Phase 4.5 does NOT fall through to LLM inference to "find something to audit". Empty reservoirs render literally in the audit section.

## Considered options

- **Embedding match.** Rejected — gains accuracy, loses the "every pattern got a verdict" guarantee, removes reviewer leverage.
- **Phase-0.5 "extract feature keywords" step.** Rejected — Phase 1 already produces keyword material; a dedicated step adds plumbing without new signal.
