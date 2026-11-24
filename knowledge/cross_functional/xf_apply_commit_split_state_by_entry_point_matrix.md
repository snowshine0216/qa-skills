---
type: cross_functional
pattern_id: xf_apply_commit_split_state_by_entry_point_matrix
title: "When a feature separates apply from save, test every consumer in every lifecycle state, not only after save"
status: draft
version: 1
created_at: 2026-11-24
created_by: human
source_evidence: "BCVE-11350: output/qa-test-plan/BCVE-11350/test-plan.md; defects=[BCVE-11831]; gap=every export case saved the report first so no case exported a prompted report whose PDF settings were applied with Done but not saved"
tier: domain_tagged
applies_to_keywords: [apply, done, save, unsaved, applied, session, export, prompt, re-prompt, refresh, save as, discard, settings, properties]
minimum_keyword_overlap: 2
applies_when: ["the feature has an apply step (Done or Apply or OK) that changes the open session before a separate save commits it", "more than one entry point or client consumes the setting (editor export or consumption export or another client)"]
applies_when_logic: any
skip_if: ["apply and save are one action", "the setting has a single consumer that only reads saved metadata"]
target_category: X-Func
placeholders: [lifecycle_states, consumers, prompted_variant]
scenario_template: "Set a distinguishable value and bring the object to each state in <lifecycle_states> (opened unchanged / applied not saved / saved / discarded with Don't Save / Save As copy / re-executed by re-prompt or refresh). In each state consume the setting through every entry in <consumers> (editor export / consumption export / other clients). Repeat every lifecycle row with <prompted_variant>."
acceptance_invariants: ["Each consumer reads the value that the lifecycle state promises: applied values in the open session and saved values everywhere else", "A prompted object in each lifecycle state gives the same result as its non-prompted twin or the difference is a documented limitation", "Discard restores the saved value for every consumer", "A Save As copy carries the applied values and the source keeps its saved ones", "Re-execution (re-prompt or refresh) does not silently fall back from applied to saved values"]
priority_hint: P1
supersedes: []
related: [xf_operation_after_unsaved_executed_template_change, xf_post_save_dirty_flag_clearing_atomic_with_persistence, xf_edit_transaction_and_pause_mode_state_clears_after_structural_mutation]
---

## Why this pattern matters

A setting with an apply step (Done) and a separate commit (Save) has at least two live values: the one applied to the open session and the one in metadata. Every consumer has to pick one, and consumers that create their own instance (an export, another client, a re-execution) can pick the saved value without saying so. Plans tend to save before every check because saving makes the state easy to set up, which leaves the "applied but not saved" column untested. The fix is a matrix: lifecycle state (opened, applied, saved, discarded, Save As, re-executed) × consumer (editor export, consumption export, other clients), with a prompted variant of each row, because prompting is the usual reason a consumer builds a fresh instance.

## Worked example

BCVE-11831, escaped from BCVE-11350 (Library report Advanced PDF Settings, 26.12): a prompted report exported from the editor while it is still "Data Retrieval Paused" ignores PDF settings applied with Done and prints the saved ones, because the export creates a new instance from the saved definition, prompts on it and exports that. Non-prompted reports, and prompted reports after Resume, use the applied settings. Every export case in the BCVE-11350 plan saved first, so the prompted × applied cell was never run; it was found later in an audit (run 20261118-1132, `audit/missed-BCVE-11831.md`) and ruled a known limitation. See [[library-report-pdf-export-limitations-BCVE-11350]].
