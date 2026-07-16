# BCIN-9142 — Prior Generation Draft (Self-Reference)

This page represents a QA plan the sibling-retrieval lane itself produced for
BCIN-9142 in an earlier generation, stored under the shared 0_Feature space
like any other sibling candidate.

## Why this row exists in the benchmark

This row's `page_key` is `BCIN-9142`, identical to the
`current-key-exclusion-dedicated` case's `current_key`. Its title and excerpt
are worded to closely mirror the case's own profile so that, if the
current-key exclusion filter were ever broken, this row would otherwise be
the top-ranked candidate. It is judged grade 0 with this rationale, not
grade 2, because a feature's own prior artifact is never legitimate sibling
evidence for itself.
