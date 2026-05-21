# Journey Synthesis Contract

The `## Journey Synthesis Table` is the authoritative cross-phase manifest of user journeys for a feature. It is first authored in **phase 4a** and is preserved verbatim by every later phase. This document is the source of truth for the table's format, the chain-cell content rules, and the N/A justification patterns.

## Required heading

The heading MUST be exactly `## Journey Synthesis Table` (two leading `#`, capitalized as shown). Sub-headings (`### Journey Synthesis Table`) and other variants fail `validateJourneySynthesisTablePresent`.

## Required columns

The table header MUST be:

    journey_name | happy_path_chain | interruption_chain | recovery_chain | evidence_source | na_justification

All six columns are mandatory. Extra columns after `na_justification` are joined back into the `na_justification` cell by the parser, so do not add new columns — fold any extra metadata into `na_justification`.

## Verbatim chain-segment rule (QPO-5)

Each `→`-separated segment inside `happy_path_chain`, `interruption_chain`, and `recovery_chain` MUST be a **verbatim scenario title** from the same draft. "Scenario title" means the text that follows the `<P?>` priority tag on a scenario bullet (with any `[ACn]` acceptance-criterion prefix preserved exactly). Descriptive prose is forbidden in chain cells — the chain is a manifest of scenarios, not a re-narration of them.

Example of correct chain segments (the titles below appear verbatim somewhere else in the same draft as `* <P1> Author copies …`):

    | Author copies a free-form group | [AC1] Author copies a free-form group to a different page → Group lands on destination preserving order → Undo restores source page | … | … | jira_issue_BCED-4819.md §AC1 | — |

Example of incorrect prose chain segments (will fail `validateJourneySynthesisTablePreservation`):

    | Author copies a free-form group | Open dashboard in design mode → open three-dot menu on Free Form group container → choose Copy To → choose different panel | … | … | … | — |

When a journey has no link for a given chain (no interruption case identified, no recovery case applies), use a single em-dash `—` or the literal string `N/A` for the entire cell, NOT a prose stub. Use the `na_justification` column to document why the chain is empty.

## Arrow character rule

All chain segments are joined with the Unicode arrow `→` (U+2192). The ASCII digraph `->` is forbidden anywhere in the draft — `validatePhase4aSubcategoryDraft` fails the moment it sees the literal two-character sequence.

## N/A justification patterns

Use the `na_justification` column to document any of the following:

| Pattern | When to use | Format |
| --- | --- | --- |
| `synthesis journey` | The journey is a phase 4a synthesis with no direct evidence pointer. | `synthesis journey — derived from <evidence_artifact> §<section>` |
| `non-applicable interruption` | Feature has no interrupt path; chain cell is `—`. | `non-applicable interruption — feature is read-only and cannot be interrupted` |
| `non-applicable recovery` | Feature has no failure case; chain cell is `—`. | `non-applicable recovery — happy path is atomic, no partial state to recover` |
| `deferred` | Journey is tracked for a future release; chain cells are `—`. | `deferred — tracked under <ticket-id>` |

Leave the cell as `—` (em-dash) only when the row also documents the omission elsewhere; an empty `na_justification` with em-dash chains will be advisory-flagged by `validateE2EMinimum`.

## Row preservation contract

Once the table appears in phase 4a:

- `validateJourneySynthesisTablePreservation` (phase 4b → 5a → 5b → 6) requires every later phase's draft to retain all rows. Row count may grow, never shrink.
- Each `→`-separated chain segment is checked against the **current draft's** scenario titles — if the title was renamed in a later phase, the chain cell must be updated to match.
- Reviewers may rewrite the prose in evidence_source or na_justification cells; chain cells may only be rewritten when the underlying scenario titles change.

## Quick checklist for drafters

- [ ] Header exactly `## Journey Synthesis Table`.
- [ ] Six columns: `journey_name | happy_path_chain | interruption_chain | recovery_chain | evidence_source | na_justification`.
- [ ] Every `→`-separated chain segment matches a `* <P?> <title>` line elsewhere in the draft (case-sensitive, including any `[ACn]` prefix).
- [ ] Unicode `→` (U+2192) for all arrows; zero occurrences of ASCII `->`.
- [ ] Empty chains are `—` plus a `na_justification` entry, not prose.
