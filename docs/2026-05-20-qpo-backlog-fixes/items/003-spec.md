# Item 003 — Journey-synthesis validator grouped errors (QPO-6)

## Goal

A single mis-written `## Journey Synthesis Table` chain row currently emits one validator error per `→`-separated segment — easily 50+ errors for a row with 5 prose segments across 3 chain columns × N rows. The operator cannot tell which rows are broken. Group the failures by `rowIndex` so each broken row produces one diagnostic listing every unmatched segment together with the best fuzzy-match suggestion.

## Acceptance criteria

1. `validateJourneySynthesisTablePreservation` emits at most ONE failure per Journey Synthesis Table row, regardless of how many segments in that row are stale.
2. Each failure names the row's `journey_name` and lists each unmatched `(chain_column, missing_title, suggestion)` triple inline. Example:
   ```
   Journey Synthesis Table row 1 ("Author copies a free-form group") has 3 stale chain references:
     - happy_path_chain: "Open dashboard in design mode" — did you mean "[AC1] Open dashboard in design mode"?
     - happy_path_chain: "open three-dot menu on Free Form group container" — no close match found
     - interruption_chain: "Network drop mid-copy" — did you mean "Copy fails on network drop"?
   ```
3. The existing fuzzy-match suggestion behavior (Levenshtein ratio ≤ 0.6) is preserved.
4. The two existing tests in `qaPlanValidators.test.mjs` (G5 cluster) for stale chain references continue to pass after their assertions are updated to match the grouped format.
5. Two new test cases cover (a) one row with multiple stale segments across two chain columns → one failure listing all segments, and (b) two rows both stale → two failures each grouping its own segments.

## Non-goals

- Changing the underlying staleness detection in `findStaleChainTitles` (still operates per segment).
- Changing the fuzzy-match threshold or algorithm.
