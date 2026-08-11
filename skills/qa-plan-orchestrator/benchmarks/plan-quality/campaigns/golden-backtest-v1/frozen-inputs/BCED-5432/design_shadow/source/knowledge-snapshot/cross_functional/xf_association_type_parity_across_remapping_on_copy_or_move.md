---
type: cross_functional
pattern_id: xf_association_type_parity_across_remapping_on_copy_or_move
title: Association-type parity across remapping on copy / move / duplicate
status: draft
version: 1
created_at: 2026-05-26T12:00:00.000Z
created_by: qa-plan-orchestrator-completeness-lens-followup
source_evidence: "Plan-vs-plan comparison BCED-4819 vs copy-group-plan: report identified that the planner covers selector-target remapping on copy/move but omits parallel coverage for sibling association types (Global Legend → target visualization associations; visualization-as-filter → target associations). This is a recurring shape — wherever a feature copies/moves an entity that holds cross-references, multiple association types may exist on the same entity, and each association type has its own remapping rules."
tier: domain_tagged
applies_to_keywords: [copy, move, duplicate, association, remap, target, legend, filter, dependency, reference, link, cross-reference]
minimum_keyword_overlap: 2
applies_when: [feature adds a copy / move / duplicate operation on an entity that holds cross-references, the entity supports more than one type of cross-reference relationship (filter targets, legend associations, visualization-as-filter, dependency links, ownership links, group memberships), the copy or move operation must decide how each association type remaps on the destination]
applies_when_logic: any
skip_if: [the entity holds only one type of cross-reference, or the feature is read-only and never copies or moves the entity]
target_category: Core Functional Flows
placeholders: [primary_association_type, sibling_association_types, remapping_branches]
scenario_template: "For each association type the entity holds (<primary_association_type> and every sibling type <sibling_association_types>), cover each remapping branch (<remapping_branches>): all referenced targets co-copied (associations remap to the copied targets), no referenced targets co-copied (associations cleared with no broken-reference indicator), partial overlap (associations remap to the co-copied subset and drop references to non-copied targets)."
acceptance_invariants:
  - Every association type the design surfaces has at least one scenario covering the all-targets-co-copied case
  - Every association type has at least one scenario covering the no-targets-co-copied case where associations must be cleared with no broken-reference indicator on the destination
  - Every association type has at least one scenario covering the partial-overlap case where some targets are co-copied and some are not
  - Each scenario verifies the source entity's associations remain unchanged after the operation
  - Interaction with the destination copy uses only the co-copied targets — never leaks into source-side targets
priority_hint: P1
supersedes: []
related: []
---

## Why this pattern matters

When a feature adds a copy / move / duplicate operation on an entity that holds cross-references, planners reliably pick the most prominent association type (commonly the headline filter or selector target) and exhaustively cover its remapping branches. Sibling association types — global legend associations, visualization-as-filter relationships, dependency links, ownership pointers — share the same copy / move action but have their own remapping rules. Each one is a distinct mechanism that can fail independently. If the QA plan covers remapping for one association type and silently treats the others as analogous, the sibling association types ship untested.

## The blind spot

Once the plan has a "selector-target remapping" coverage block, the planner stops thinking about remapping. The author skipped:

- Global Legend associations on the same entity
- Vis-as-filter (visualization-as-filter) relationships
- Any other cross-reference type the design enumerated

Each sibling association type carries the same three branches (all-in / none-in / partial). Each needs its own coverage.

## Worked recognition heuristic

When auditing a draft for an entity-copy or entity-move feature, list every association type the design doc surfaces on the affected entity. If the draft covers remapping for one type but not the others, the pattern applies.

## Worked example (feature-agnostic)

A "copy document to another workspace" feature where a document holds:
- author / owner association
- tag associations
- linked-document associations
- comment-thread associations

The plan covers tag remapping (all tags carry forward, missing tags drop) but says nothing about how linked-document associations behave when the linked targets are not co-copied. This pattern catches the gap — the plan needs linked-document remapping coverage in parity with tag remapping.
