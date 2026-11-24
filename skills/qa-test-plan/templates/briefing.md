# <KEY> briefing for the QA owner

Companion to [test-plan.md](test-plan.md). Written for an owner who has never seen this feature. Sources: <Jira keys, design page, PRs read>. Mark anything not stated in a source with *Inference:*.

## The feature in 2 minutes

- **Today:** <the user problem, or the legacy behavior this replaces, in one or two sentences>.
- **This feature:** <what changes, on which surface, and the entry point a tester clicks>.
- **Where the data lives:** <what is persisted and where, and which other clients read or write it>.
- **Lifecycle:** <how a change is applied, saved, cancelled, or discarded>.
- **Out of scope:** <the explicit boundaries, each with its source>.

## ★ Must-know

Facts that surprise someone new to the feature, or that would make them file a wrong defect or miss a real one. Each item names the cases that depend on it, and each of those case titles carries ★ in the plan.

1. **<short headline>.** <the sourced fact and why it matters to a tester>. TC-01.

## Align with developers

Questions and comparisons to settle with the developers, written so the owner can paste them into Jira. When an answer arrives, mark the row **Decided:** and move the answer into the plan's Assumptions.

| # | Ask / compare | Why it matters | Plan link |
|---|---|---|---|
| 1 | <the question, or the code-vs-design mismatch to confirm> | <the expected result or release decision it unblocks> | Q1, TC-01 |

## ⚠ Risks to watch

The risks that can ship a defect unnoticed, highest first. Each bullet starts with a bold risk name and names the cases that cover it. Mirror these rows with ⚠ in the plan's Risks table.

- **<risk name>.** <how it would show up, and what the tester must do to catch it>. TC-01.

## Objects to provide

Filled once the environment is known, normally in the detailed stage. Until then, write "Pending environment" plus the kinds of objects the cases need. List each object or account the owner must create or supply, with what it needs and which cases use it. Name accounts only by environment-variable name. Flag anything that has to be captured before an upgrade, and anything that must be a copy because the feature writes to it.

| # | Object | What it needs | Used by |
|---|---|---|---|
| O1 | `<stable name>` | <capability the cases need, or a candidate from the inventory to verify> | TC-01 |

## State combinations (behavior model)

Include only when the plan has a behavior model; delete this section otherwise. Copy the table from [model/coverage.md](model/coverage.md) unchanged, and copy it again whenever that table changes. Each row is a feature step taken from a report state, with the case that covers it or why it is not tested. Read the `Not tested` rows closely: nobody will try those combinations. The model describes the requirements as sourced, not the product, and finds no defects by itself.

<details><summary><N> arrows: <n> covered by cases, <m> not tested</summary>

| From | Step | To | Covered by |
|---|---|---|---|
| <report state> | <feature step> | <report state> | TC-01 |

</details>

## Code findings from the PRs

Optional. Include only when linked PRs were read. Label it current implementation, not the final contract, and turn every mismatch with the design into a row under Align with developers.
