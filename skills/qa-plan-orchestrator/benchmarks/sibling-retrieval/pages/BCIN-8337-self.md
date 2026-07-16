# BCIN-8337 — Prior Generation Draft (Self-Reference)

This page represents a QA plan the sibling-retrieval lane itself produced for
BCIN-8337 in an earlier generation. It is stored under the shared 0_Feature
space like any other sibling candidate.

## Why this row exists in the benchmark

Acceptance criterion 3 of the sibling-retrieval spec requires that "a page
whose own key equals the current Jira key is never selected by the sibling
lane." This row's `page_key` is set to `BCIN-8337` — identical to the
`current_key` of the `bcin-8337-sparse-generic-summary` case — specifically
so the benchmark can prove the exclusion actually fires, rather than merely
assuming it. If exclusion were broken, this page's near-identical wording to
the case's own profile would otherwise make it the top-ranked candidate.
