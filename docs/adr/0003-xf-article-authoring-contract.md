# XF article authoring contract: canonical fields, explicit placeholders, cross-cut selector, `skip_if` dominance

Six rules govern how XF pattern articles couple to auditor behavior. Together they constrain the LLM's degrees of freedom enough to make audit-table output reviewable and run-to-run stable.

## Rule 1 — Canonical `applies_to_keywords` retrieval field

New XF pattern articles use `applies_to_keywords` as the canonical retrieval field. `applies_to_feature_keywords` is accepted as a compatibility source for current corpus articles when the canonical field is absent; catalog/projection normalizes it into `applies_to_keywords` before retrieval. `applies_to_scenario_keywords` is optional structured metadata for prompt/debug context and is not part of the main feature-token overlap by default.

## Rule 2 — Canonical `target_category` values

New and edited XF pattern articles use a canonical QA plan layer as `target_category`, or the special value `"cross-cut AC"`. Projection may normalize current corpus aliases such as `Regression`, `UI`, `Functional`, `Error`, and `Export`, but that alias map is a compatibility bridge rather than an authoring surface. Unknown aliases fail corpus health and selected-article projection.

## Rule 3 — Accepted `tier` values

New and edited XF pattern articles may use `tier: universal`, `tier: domain_tagged`, `tier: core`, or `tier: edge`. `universal` requires empty `applies_to_keywords` and `minimum_keyword_overlap: 0`. `domain_tagged`, `core`, and `edge` require non-empty retrieval keywords and use the same deterministic overlap behavior with default `minimum_keyword_overlap: 2`. `core` and `edge` are author/debug labels, not ranking or priority signals.

## Rule 4 — Explicit `placeholders:` block

`scenario_template` placeholders are declared in frontmatter with `name`, `description`, `source` (`feature_context | enumerated | constant`), `cardinality` (`one | many`), and optional `values`. The auditor must fill every declared placeholder; an unfillable one produces a SKIPPED verdict with a dedicated reason `"placeholder <name> unfillable: <reasoning>"`, distinct from a `skip_if` match. Without explicit declaration, "scenario_template is parametric, never literal" cannot be enforced — it would depend on prose conventions.

## Rule 5 — Cross-cut `applies_to_scenarios:` selector

When `target_category == "cross-cut AC"`, the article must declare an `applies_to_scenarios` block (`priority_min`, `categories`, `exclude_if_scenario_text_matches`) and a non-empty `acceptance_invariants` list. The auditor doesn't improvise scenario selection per run; it filters by the declared rule, then the post-transformer injects a one-line `[XF-<pattern_id> applies](#xf-<pattern_id>)` bullet on each matched scenario. Full `acceptance_invariants` text lives once in the audit-table row anchored at the same ID, preventing line-bloat.

## Rule 6 — `skip_if` dominance

If any `skip_if` clause matches feature context, the verdict is SKIPPED regardless of any matched `applies_when` clauses. Article authors never have to reason about precedence — exclusions beat inclusions, period. The auditor still quotes the matched `applies_when` clauses in its reasoning for full provenance, but the outcome is unambiguous.

## Style guarantee enforced at promotion

Stage B's promotion rubric (§7.2) gains a fifth question: every `applies_when` / `skip_if` clause must be answerable from the feature-context bundle alone (Jira + draft plan + ledger + out-of-scope), not from world knowledge. Clauses like `"feature is similar to past lifecycle bugs"` fail review; clauses like `"feature has a 'convert' action"` pass.
