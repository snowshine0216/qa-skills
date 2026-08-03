# Context Index Schema

## Artifact Lookup Lineage

`artifact_lookup_<feature-id>.md` is orchestrator-owned. Its producer and consumer columns
come only from append-only trace `io` rows; an existing file with no matching I/O evidence is
labelled `untraced`, never assigned to a phase by filename. Policy requirements remain a
separate column from actual consumption. Sibling XMind rows join `_fetch.json` by
`artifact_id` and expose page/attachment/version/filename, binary and converted hashes,
source token, and generation digest. An XMind under `sibling_plans_*` without a manifest row
fails the lookup refresh closed. Agents must not edit phase checkmarks or consumption claims.

## Feature Summary

- plain-language summary
- affected user type
- business intent

## Feature Classification

- `user_facing` or `non_user_facing`
- supporting source artifact or explicit user confirmation
- note about EndToEnd requirement

## Source Inventory

- artifact
- source family
- why it matters
- confidence
- policy tag (`primary`, `support_context`, `deep_research`, `deep_research_fallback`, `request_audit`)

## Primary User Journeys

- journey name
- trigger/entry
- user goal
- completion signal

## Entry Points

- entry point
- source evidence

## Core Capability Families

- one normalized capability family per bullet

## Scenario Units

- scenario id
- parent capability family
- user-visible trigger
- required visible outcome
- recommended section
- priority
- source artifacts
- merge policy (`must_stand_alone` | `may_merge_with_same_outcome` | `out_of_scope_only_with_reason`)

Capability families are grouping aids only. Distinct user-visible flows with different triggers, outcomes, or risks must become separate scenario units.

## Error / Recovery Behaviors

- trigger
- recovery expectation
- evidence
- trigger status

## Known Risks / Regressions

- risk source
- risk summary
- coverage implication

## Permissions / Auth / Data Constraints

- roles
- auth flows
- restrictions

## Environment / Platform Constraints

- platform or environment
- support rule

## Setup / Fixtures Needed

- test data
- account role
- prerequisite environment

## Unsupported / Deferred / Ambiguous

- unresolved item
- reason
- proposed treatment

## Mandatory Coverage Candidates

- candidate id
- capability or journey
- recommended coverage type
- source artifacts
- `knowledge_pack_row_id` when the candidate originated from a knowledge pack retrieval row
- retrieval metadata when the candidate originated from `knowledge_pack_retrieval_<feature-id>.json` (`row_type`, `match_method`, `query_source`)

Scenario units and mandatory coverage candidates may overlap, but they are not interchangeable:

- coverage candidates prove nothing was silently dropped
- scenario units preserve testcase granularity
- priority behavior is unchanged in this pass
- support issue summaries and deep research artifacts become mandatory coverage candidates when the request requires them
- knowledge-pack retrieval rows become mandatory coverage candidates when a pack is active, even when they later end as explicit exclusions or release gates

## Traceability Map

- fact id
- artifact source
- extracted fact
- normalized interpretation
- planning consequence
