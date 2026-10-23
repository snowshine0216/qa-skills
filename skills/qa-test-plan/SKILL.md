---
name: qa-test-plan
description: Draft or continue a feature QA plan through its human-approved skeleton and detailed stages.
version: 0.1.0
command: echo "doc-only skill — follow the planning instructions in SKILL.md"
disable-model-invocation: true
---

# QA test plan

Given a Jira feature key, create or continue `qa-plans/<KEY>/test-plan.md`. Keep the plan readable and editable by its owner. Read the [skeleton template](templates/skeleton.md), [coverage guide](references/coverage.md), and [surfaces and objects guide](references/surfaces-and-objects.md) when their rules apply.

## Skeleton stage

1. Read the feature, comments, acceptance criteria, and linked issues in Jira. Record each source read under Context. Follow linked defects back to their expected behavior and add regression cases for relevant defects. Keep source statements distinct from inference.
2. Once, ask the owner for the design document or an explicit “no design”, and for the Figma file or frames. If either is unavailable or unanswered, record it as an open question; do not infer design decisions.
3. Once, ask whether this feature ports a legacy surface. If yes or unresolved, inspect a relevant sourced capability matrix when one exists. Cover its dimensions and retain every `Unconfirmed` item as an open question. Do not treat WebStation as proof of native Workstation behavior.
4. Search `knowledge/cross_functional/` for relevant patterns. Check each candidate's `applies_when` against the feature and apply `skip_if` first; when it matches, write a case under its `target_category`. Keep no more than five scenarios per pattern.
5. Draft the short skeleton from the template. Use global `TC-01` IDs and one line per case. Include the fixed categories, free-form subcategories, editable team-standard defaults, a reason for every empty category, and coverage rows that point to cases that exist.
6. Check the [coverage guide](references/coverage.md) and [surfaces and objects guide](references/surfaces-and-objects.md) against the evidence. Add only applicable checks; preserve unknowns as questions instead of filling gaps with guesses.
7. Ask unresolved questions one at a time in chat, in priority order. Keep every unanswered question in the file. When the owner answers, move it to Assumptions with the answer and who supplied it. The owner may also edit the file directly.
8. Present the skeleton and check it against the self-review in the template. Keep it within 60 lines plus 1.5 lines per case. Set `Status: skeleton` and stop for owner review.

The owner alone opens the next stage by changing the status to `skeleton-approved` or saying so in chat. Never approve on the owner's behalf.

## Detailed stage

Continue the same file only after skeleton approval. Follow the #1083 contract in the existing plan or user-provided instructions: expand cases, identify objects and environment, and add regression and exit criteria. Ask for missing decisions; preserve unanswered items. Keep the approved skeleton's intent visible and let the owner decide any scope change.

## Completion

The skeleton is ready when the shared plan reader accepts it, all coverage references resolve, all empty categories explain why, the line budget holds, and the owner can change the single status line to approve it.
