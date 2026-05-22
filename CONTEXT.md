# qa-skills

This repo bundles QA-focused agent skills that read Jira / Confluence / Jenkins / wiki state and produce structured artifacts (test plans, defect reports, RCAs, etc.). The language below covers the cross-functional augmentation work for `qa-plan-orchestrator`; expand as new domains are grilled.

## Language

### Wiki

**Article**:
The umbrella term for any markdown file in `knowledge/` indexed by `knowledge/_catalog.json`. Every article has frontmatter and a body and is consumed by one or more skills via tag/keyword retrieval.
_Avoid_: Page, document, entry.

**Snapshot article**:
An article whose body is human-prose context about a single feature. Currently lives under `knowledge/domain/` (`type: domain`) or `knowledge/operational/` (`type: operational`). Authored by `qa-plan-orchestrator` Phase 7 and read back as prose context in Phase 0 of future runs.
_Avoid_: Feature article, context article.

**XF pattern article**:
An article whose body is a reusable, parametric test pattern with machine-readable applicability guards. Lives under `knowledge/cross_functional/` with `type: cross_functional`. Authored by `qa-plan-gap-miner` from (plan, defects report) pairs, promoted by human review, and consumed by the `qa-xf-auditor` subagent in `qa-plan-orchestrator` Phase 4.5.
_Avoid_: Pattern (alone — ambiguous with general design patterns), cross-functional template.

**Pattern ID**:
The stable slug that identifies an XF pattern article across versions and `supersedes` chains. Stored in the article's frontmatter as `pattern_id` and surfaced in plans as a `[XF-<pattern_id>]` tag.
_Avoid_: Slug (used for snapshot articles), article ID.

**Reservoir**:
The set of XF pattern articles in `status: published` plus the domain-tagged subset whose keyword overlap with the current feature meets `minimum_keyword_overlap`. The reservoir is what the auditor evaluates; it is recomputed per QPO run, not a stored object.
_Avoid_: Pattern library, knowledge base.

### Skills and phases

**Gap-miner**:
The `qa-plan-gap-miner` skill. Reads one feature's `qa_plan_final.md` + defects report; emits XF pattern articles in `status: draft`. Pure plumbing around the `qa-gap-analyzer` subagent.

**Auditor**:
The `qa-xf-auditor` subagent invoked in QPO Phase 4.5. Reads the draft plan + feature context + reservoir; emits an apply / already_covered / skipped verdict per reservoir pattern.

**XF audit**:
The Phase 4.5 step in `qa-plan-orchestrator` between draft (Phase 4) and review (Phase 5a). Produces the "Cross-Functional Coverage Audit" section in the final plan.

**Feature keyword bag**:
The union of Jira labels, Jira components, and the keyword list emitted by Phase 1 (Source-Family Analysis), all lowercased and split on non-alphanumeric characters into single tokens. Used as the left side of the deterministic retrieval-match check against an XF pattern's `applies_to_keywords`. Universal-tier patterns bypass this check.
_Avoid_: Feature tags, feature keywords (singular form is fine when contextually clear).

**Canonical layers**:
The fixed enum of 10 plan section headers QPO validates: `EndToEnd, Core Functional Flows, Error Handling / Recovery, Regression / Known Risks, Compatibility, Security, i18n, Accessibility, Performance / Resilience, Out of Scope / Assumptions`. Defined in `scripts/lib/qaPlanValidators.mjs:119`. The XF pattern article's `target_category` field is drawn from this enum plus one special value, `"cross-cut AC"`.

**Cross-cut AC pattern**:
An XF pattern whose `target_category == "cross-cut AC"`. Instead of appending a new scenario to a section, the auditor attaches a one-line `[XF-<pattern_id> applies]` bullet to multiple existing scenarios; the full text lives only in the audit table. Contrasts with **scenario-appending pattern** (the default case, which appends fully-formed scenarios to a canonical layer).

**Section auto-creation**:
When an XF pattern is APPLIED but its `target_category` layer is absent from the draft plan, the Phase 4.5 post-transformer creates that section (inserted at its canonical position) and places the injected scenario(s) inside. The created section is reviewable by Phase 5a like any other section.

**`skip_if` dominance**:
A precedence rule for the auditor: if any `skip_if` clause matches the feature context, the verdict is SKIPPED regardless of any matching `applies_when` clauses. The auditor still reports the matching `applies_when` clauses in its reasoning so the audit table shows full provenance, but the outcome is unambiguous.

**Audit drift**:
The phenomenon where two QPO runs of the same feature produce different verdicts for the same XF pattern due to LLM non-determinism. Mitigated by `temperature: 0` and a strict JSON schema that requires the auditor to quote the matching clause for every TRUE judgment. The Phase 5a reviewer also receives a "changed verdicts since last run" hint when a previous `xf_audit.json` exists.

**Placeholder**:
A typed substitution slot in an XF pattern's `scenario_template`. Declared in the article frontmatter (`placeholders:` block) with `name`, `description`, `source` (`feature_context | enumerated | constant`), `cardinality` (`one | many`), and optional enumerated `values`. The auditor must fill every declared placeholder; an unfillable placeholder produces a SKIPPED verdict with reason `"placeholder <name> unfillable"`, distinct from a `skip_if` match.

**Scenario selector** (`applies_to_scenarios`):
A frontmatter block required only when `target_category == "cross-cut AC"`. Declares which draft scenarios the auditor attaches the AC to, via `priority_min`, `categories`, and `exclude_if_scenario_text_matches`. Makes cross-cut attachment rule-driven rather than auditor-improvised.

**Audit-table anchor**:
A markdown anchor on each audit-table row (`<a id="xf-<pattern_id>"></a>`) that the inline bullet `[XF-<pattern_id> applies](#xf-<pattern_id>)` links to. Lets reviewers jump from a one-line bullet on a scenario to the full `acceptance_invariants` text in one click, preserving the "no line bloat" rule.

**OVERRIDDEN_BY_REVIEW**:
A post-Phase-5b audit verdict assigned to an XF pattern whose injected scenarios were all removed during refactor. Surfaced in the reconciled audit table with the reviewer's reason; logged to `xf_audit_feedback.jsonl` for future gap-miner consumption.

**Write-boundary**:
Only `qa-plan-gap-miner` writes to `knowledge/cross_functional/`. QPO Phase 7 never does. Enforced at the API boundary: `strategy-knowledge compile --target <domain|operational>` rejects `cross_functional`.

**reinforce_additive vs reinforce_mutating**:
Two gap-miner verdicts that disambiguate the spec's single `reinforce` path. Additive appends only to `source_evidence`, stays `published`, bumps `version`. Mutating (any other frontmatter change) emits a NEW article with `supersedes: [<old_id>]` in `status: draft`; the old article stays `published` until the new one is promoted, at which point the old flips to `deprecated`. Auditor retrieval filters on `status: published`, so cutover is transparent.

**Forbidden-tokens guard**:
A small CI test per skill (`scripts/test/noFeatureCoupling.test.mjs`) that greps `scripts/lib/**/*.{mjs,sh}` against a curated `forbidden-tokens.txt` list. Mechanically enforces the §9 invariant that skill code is pure plumbing. Out of scope: tests, fixtures, benchmarks, agent prompt files, references.

**Stage B byproduct fixtures**:
Eval fixtures for both gap-miner and the auditor are derived from Stage B human-review outcomes (promote / edit / delete), not from independent cold labeling. Each review decision contributes a one-line reason; the resulting tuple (plan, defect report, reviewed-and-promoted articles + reasons) is snapshotted as the fixture. Schema migrations bring fixture migrations along under the same workflow.

## Flagged ambiguities

None yet. Future ones go here with a resolution.

## Example dialogue

> **Dev**: Phase 4.5 just injected three scenarios tagged `[XF-LIFECYCLE-REENTRY]`. Why?
>
> **QA**: The reservoir held a published XF pattern article called `xf_lifecycle_reentry_after_state_change`. Its `applies_when` matched — the feature mutates the dossier state machine via Convert. The auditor filled the `scenario_template` placeholders from the Jira context and emitted scenarios. They appear under "Regression / Known Risks" per the article's `target_category`.
>
> **Dev**: Why not just a snapshot article?
>
> **QA**: Snapshot articles describe one feature; they're not reusable. XF pattern articles are the generalized failure mechanism — the same article fires for any feature whose `applies_when` matches. That's the whole point of the closed loop with gap-miner.
