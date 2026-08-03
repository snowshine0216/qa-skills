---
# IDENTITY
type: cross_functional
pattern_id: <pattern_id_slug>
title: "<one-line title — typically begins with a layer-spanning invariant>"
status: draft
version: 1
created_at: <YYYY-MM-DD>
created_by: <qa-plan-gap-miner | human>
source_evidence: "<feature_key>: <plan_file_path>; defects=[<DEF-1>]; gap=<one-line gap quote>"

# TIERING
tier: universal
applies_to_keywords: []
minimum_keyword_overlap: 0

# APPLICABILITY GUARDS
applies_when: ["<clause-1>", "<clause-2>"]
applies_when_logic: any
skip_if: ["<clause-1>"]

# CROSS-CUT AC COVERAGE
target_category: "cross-cut AC"
applies_to_scenarios: "priority_min=P1; categories=[EndToEnd, Core Functional Flows, Regression / Known Risks]; exclude_if_scenario_text_matches=[<term-1>, <term-2>]"
acceptance_invariants: ["<invariant text — single line; the auditor anchors this at #xf-<pattern_id>>"]
priority_hint: P1

# DEDUPE / EVOLUTION
supersedes: []
related: []
---

## Why this pattern matters

<Plain-English explanation. One paragraph.>

## Worked example

<Defect-grounded example demonstrating where the cross-cutting AC was missed. One paragraph.>
