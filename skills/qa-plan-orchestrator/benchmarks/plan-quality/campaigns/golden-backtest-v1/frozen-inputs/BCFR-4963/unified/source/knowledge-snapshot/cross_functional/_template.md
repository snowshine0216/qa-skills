---
# IDENTITY
type: cross_functional
pattern_id: <pattern_id_slug>
title: "<one-line title of the cross-functional pattern>"
status: draft
version: 1
created_at: <YYYY-MM-DD>
created_by: <qa-plan-gap-miner | human>
source_evidence: "<feature_key>: <plan_file_path>; defects=[<DEF-1>, <DEF-2>]; gap=<one-line gap quote>"

# TIERING
tier: <universal | domain_tagged | core | edge>
applies_to_keywords: [<kw1>, <kw2>, <kw3>]
minimum_keyword_overlap: 2

# APPLICABILITY GUARDS
applies_when: ["<clause-1 in plain English>", "<clause-2>"]
applies_when_logic: any
skip_if: ["<clause-1>", "<clause-2>"]

# COVERAGE TEMPLATE
target_category: "<one of the 10 canonical layers>"
placeholders: ["<see body for full placeholder schema>"]
scenario_template: "<see body for the multi-line scenario template>"
acceptance_invariants: ["<invariant-1>", "<invariant-2>"]
priority_hint: P1

# DEDUPE / EVOLUTION
supersedes: []
related: []
---

## Why this pattern matters

<Plain-English explanation of WHY this is a recurring gap. Often quotes a defect summary
or names the regression mechanism. One paragraph.>

## Worked example

<One worked example drawn from source_evidence, with the exact gap quote from the gap-miner
("plan tested X but not Y; DEF-N lives in Y"). One paragraph.>
