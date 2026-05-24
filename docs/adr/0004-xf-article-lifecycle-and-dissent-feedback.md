# XF article lifecycle: additive vs mutating reinforce + reviewer-dissent feedback loop

Published XF articles are never edited in place beyond appending evidence. The gap-miner classifies each `reinforce` verdict into two paths:

- **`reinforce_additive`** — only appends to `source_evidence`. Bumps `version`. Stays `published`. Audit behavior unchanged.
- **`reinforce_mutating`** — any change to `applies_when`, `skip_if`, `scenario_template`, `placeholders`, `acceptance_invariants`, `target_category`, `applies_to_scenarios`, `applies_to_keywords`, or `tier`. Emits a NEW article in `status: draft` with `supersedes: [<old_id>]`. The old article stays `published` until the new one is promoted; at promotion, the old flips to `deprecated`. ADR-0007 relaxes auditor retrieval during the Stage A/default-on rollout: draft and published articles are eligible, while deprecated articles are excluded. Promotion still marks human confidence; deprecation still removes superseded articles from future reservoirs.

`pattern_id` stays semantic — no `_v2` suffix. The supersession chain lives in `supersedes:` only. If the existing published article is itself `deprecated`, the gap-miner refuses to chain further and exits with an operator-actionable error.

## Reviewer dissent feedback loop

Phase 5b reviewers can mutate or delete injected scenarios with the same powers as planner-authored ones. After 5b, the post-transformer reconciles the audit table by re-counting `[XF-<pattern_id>]` tags in the merged plan; a pattern whose injected scenarios were all removed flips to verdict `OVERRIDDEN_BY_REVIEW` with the reviewer's reason. Every reconciliation event appends to `output/qa-plan-orchestrator/<KEY>/xf_audit_feedback.jsonl`. Future gap-miner runs read this file across features and flag any pattern with chronic dissent as "candidate for `applies_when` revision" in `summary.md` — the actual article edit stays manual.

## Why these guarantees together

Approval at `status: draft → published` is meaningful only if the article's semantic shape can't drift after promotion. Reviewer dissent is meaningful only if it has a path back to article authors. The two rules close a feedback loop without enabling silent semantic drift in either direction.
