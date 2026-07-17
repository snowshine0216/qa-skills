---
title: Capability Matrix — Test Fixture (overlap-violating)
type: domain
tags: [capability-matrix, advanced-sort, fixture]
source: legacy-capability-research/fixture-overlap
status: draft
---

Synthetic fixture reproducing the exact Gap-3 incident shape: a value
(`grid-metric-position:middle`) sits in BOTH the trusted machine block AND the declared
`## Unconfirmed` section for the same id. `subtractUnconfirmedValues` must remove it from the
returned stanzas and report a `CAPABILITY_UNCONFIRMED_OVERLAP` diagnostic rather than silently
letting it flow through as confirmed.

## Capability matrix

```
id: grid-metric-position
values: top | middle | bottom
axes: -
source: KB2 verified: 2026-07-13
```

## Unconfirmed

- id: grid-metric-position:middle
  reason: fixture — deliberately left in the machine block above to reproduce the incident

## Sources

- KB2 — https://example.invalid/kb2 (verified 2026-07-13)
