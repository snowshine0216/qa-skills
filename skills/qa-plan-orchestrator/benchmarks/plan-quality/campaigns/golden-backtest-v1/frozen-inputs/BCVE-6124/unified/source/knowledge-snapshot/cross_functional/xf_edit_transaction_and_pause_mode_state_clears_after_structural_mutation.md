---
type: cross_functional
pattern_id: xf_edit_transaction_and_pause_mode_state_clears_after_structural_mutation
title: Edit transaction, pause, and lock state must settle after structural mutations
status: draft
version: 1
created_at: 2026-05-23T08:51:31.222Z
created_by: qa-plan-gap-miner
source_evidence: "BCIN-3830: qa_plan_final.md; defects=[BCIN-8326, BCIN-8530]; gap=plan asserts dirty indicator and persistence, but not transaction-mode, pause-mode, edit-lock, and count-state settling after row-set structural edits"
tier: domain_tagged
applies_to_keywords: [transaction, pause mode, edit lock, structural mutation, row set]
minimum_keyword_overlap: 2
applies_when: [feature performs structural edits in an authoring surface, the surface tracks transaction mode, pause mode, edit lock, warning dialogs, or attribute/metric counts during edits]
applies_when_logic: any
skip_if: [the feature has no authoring transaction state and no edit lock or pause mode]
target_category: Error Handling / Recovery
placeholders: [structural_mutations, state_indicators]
scenario_template: "Perform <structural_mutations> while observing <state_indicators>. Expect transaction, pause, warning, and edit-lock state to settle to the documented post-action value after the mutation completes."
acceptance_invariants: [Adding row sets disables or exits transaction mode as designed, Edit locks and warning dialogs clear after successful structural mutation completion, Attribute and metric counts reflect the post-mutation structure in pause mode, Failed mutations leave state indicators consistent and recoverable]
priority_hint: P1
supersedes: []
related: []
---
## Why this pattern matters
Authoring surfaces often maintain independent dirty, transaction, pause, and lock state. Structural edits must settle all of them, not only the persisted object.

## Worked example
BCIN-8530 shows transaction mode remaining enabled after adding a row set, while BCIN-8326 shows attribute/metric counts wrong in pause mode.